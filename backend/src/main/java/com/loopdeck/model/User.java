package com.loopdeck.model;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Column;
import java.time.Instant;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.AllArgsConstructor;
import lombok.Builder;

@Entity
@Table(name = "users")
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class User {

    @Id
    private String id;

    @Column(nullable = false, unique = true)
    private String email;

    @Column(nullable = false)
    private String name;

    @Column(name = "password_hash")
    private String passwordHash;

    @Column(name = "google_id", unique = true)
    private String googleId;

    @Column(name = "created_at")
    private Instant createdAt;

    /** Versión (versionCode) de la app de Android con la que abrió la cuenta por última vez; null si nunca. */
    @Column(name = "android_app_version")
    private Integer androidAppVersion;

    /** Cuándo abrió la cuenta por última vez desde la app de Android. */
    @Column(name = "android_app_seen_at")
    private Instant androidAppSeenAt;

    /** Zona horaria (nombre IANA) en la que se cuenta su día de estudio; null, la del servidor. */
    @Column(name = "time_zone")
    private String timeZone;
}
