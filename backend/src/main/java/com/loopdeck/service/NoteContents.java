package com.loopdeck.service;

import com.loopdeck.interceptor.ContentMemory;
import com.loopdeck.model.Note;
import com.loopdeck.repository.NoteRepository;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.util.AbstractCollection;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Carga el contenido de las notas sin que una respuesta ocupe más de unos megas de memoria. Primero se mira cuánto
 * ocupa cada una (columna {@code content_bytes}: el texto real, no lo que mide comprimido en la base) y después se
 * leen solo las que caben. Hay que llamarlo fuera de una transacción: puede esperar a que haya sitio.
 */
@Component
public class NoteContents {
    private static final int MB = 1024 * 1024;
    /** Contenido de una tanda de estudio: quien pide más de lo que cabe recibe menos tarjetas y pide otra después. */
    static final int BATCH_BYTES = 4 * MB;
    /** Lo que se lee de una vez al escribir una respuesta que tiene que llevarlo todo. */
    static final int GROUP_BYTES = 2 * MB;
    /** Notas por consulta, aunque sean pequeñas. */
    static final int GROUP_NOTES = 500;

    record Sized(String id, int bytes) {}

    private final JdbcTemplate jdbc;
    private final NoteRepository notes;
    private final ContentMemory memory;

    public NoteContents(JdbcTemplate jdbc, NoteRepository notes, ContentMemory memory) {
        this.jdbc = jdbc;
        this.notes = notes;
        this.memory = memory;
    }

    /** Las primeras notas de la lista que caben juntas en {@code maxBytes}, por id; como mínimo, una. */
    Map<String, Note> loadFirst(String account, Collection<String> ids, int maxBytes) {
        if (ids.isEmpty()) return Map.of();
        List<String> wanted = ids.stream().distinct().toList();
        Map<String, Integer> bytes = new LinkedHashMap<>();
        wanted.forEach(id -> bytes.put(id, 0));
        jdbc.query("SELECT id, COALESCE(content_bytes, 0) AS bytes FROM notes WHERE id = ANY(?)",
            statement -> statement.setArray(1, statement.getConnection().createArrayOf("varchar", wanted.toArray())),
            row -> { bytes.put(row.getString("id"), row.getInt("bytes")); });
        List<Sized> fitting = fitting(bytes.entrySet().stream().map(entry -> new Sized(entry.getKey(), entry.getValue())).toList(), maxBytes);
        return load(account, fitting);
    }

    Map<String, Note> load(String account, List<Sized> chosen) {
        memory.reserve(account, bytes(chosen));
        return read(chosen);
    }

    /**
     * Todas las notas de la lista, en su orden, leídas por grupos a medida que se recorre: al escribir la respuesta
     * solo hay un grupo en memoria. Las que se borren entretanto no salen.
     */
    <T> Collection<T> all(String account, List<Sized> chosen, Function<Note, T> as) {
        int largest = chosen.stream().mapToInt(Sized::bytes).max().orElse(0);
        memory.reserve(account, Math.min(bytes(chosen), Math.max(GROUP_BYTES, largest)));
        if (bytes(chosen) <= GROUP_BYTES && chosen.size() <= GROUP_NOTES) return inOrder(chosen, read(chosen), as);
        return new AbstractCollection<>() {
            @Override public int size() { return chosen.size(); }
            @Override public Iterator<T> iterator() {
                Iterator<List<Sized>> groups = groups(chosen, GROUP_BYTES);
                return new Iterator<>() {
                    private Iterator<T> group = Collections.emptyIterator();
                    @Override public boolean hasNext() {
                        while (!group.hasNext() && groups.hasNext()) {
                            List<Sized> next = groups.next();
                            group = inOrder(next, read(next), as).iterator();
                        }
                        return group.hasNext();
                    }
                    @Override public T next() { hasNext(); return group.next(); }
                };
            }
        };
    }

    /** Parte la lista en grupos seguidos que no pasan de {@code maxBytes}, salvo una nota que ya sea mayor. */
    static Iterator<List<Sized>> groups(List<Sized> all, int maxBytes) {
        return new Iterator<>() {
            private int from;
            @Override public boolean hasNext() { return from < all.size(); }
            @Override public List<Sized> next() {
                List<Sized> group = fitting(all.subList(from, Math.min(all.size(), from + GROUP_NOTES)), maxBytes);
                from += group.size();
                return group;
            }
        };
    }

    private static List<Sized> fitting(List<Sized> all, int maxBytes) {
        var fitting = new ArrayList<Sized>();
        long total = 0;
        for (Sized note : all) {
            total += note.bytes();
            if (!fitting.isEmpty() && total > maxBytes) break;
            fitting.add(note);
        }
        return fitting;
    }

    private Map<String, Note> read(List<Sized> chosen) {
        return chosen.isEmpty() ? Map.of() : notes.findAllById(chosen.stream().map(Sized::id).toList()).stream()
            .collect(Collectors.toMap(Note::getId, note -> note));
    }

    private static <T> List<T> inOrder(List<Sized> chosen, Map<String, Note> loaded, Function<Note, T> as) {
        return chosen.stream().map(note -> loaded.get(note.id())).filter(Objects::nonNull).map(as).toList();
    }

    private static long bytes(List<Sized> chosen) {
        return chosen.stream().mapToLong(Sized::bytes).sum();
    }
}
