package com.loopdeck.controller;

import jakarta.validation.Constraint;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import jakarta.validation.Payload;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import java.nio.charset.StandardCharsets;

/**
 * Tamaño máximo de una contraseña nueva: 72 bytes en UTF-8, lo que admite BCrypt. Una tilde o una eñe ocupan dos y
 * un emoji cuatro. Es la única validación cuyo mensaje se enseña tal cual: el límite no es evidente.
 */
@Target({ElementType.FIELD, ElementType.PARAMETER, ElementType.RECORD_COMPONENT})
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = NewPassword.Validator.class)
public @interface NewPassword {
    int MAX_BYTES = 72;

    String message() default "La contraseña es demasiado larga: como máximo 72 caracteres (tildes, eñes y emojis cuentan como varios)";
    Class<?>[] groups() default {};
    Class<? extends Payload>[] payload() default {};

    class Validator implements ConstraintValidator<NewPassword, String> {
        @Override
        public boolean isValid(String password, ConstraintValidatorContext context) {
            return password == null || password.getBytes(StandardCharsets.UTF_8).length <= MAX_BYTES;
        }
    }
}
