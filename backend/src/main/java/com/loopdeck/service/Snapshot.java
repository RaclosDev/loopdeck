package com.loopdeck.service;

import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.function.Supplier;

/** Varias consultas que ven la base de datos en el mismo instante, y solo mientras duran: después suelta la conexión. */
final class Snapshot {
    private Snapshot() {}

    static <T> T read(PlatformTransactionManager transactions, Supplier<T> queries) {
        var template = new TransactionTemplate(transactions);
        template.setReadOnly(true);
        template.setIsolationLevel(TransactionDefinition.ISOLATION_REPEATABLE_READ);
        return template.execute(status -> queries.get());
    }
}
