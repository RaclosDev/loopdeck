package com.loopdeck.exception;

/** Dato rechazado con un motivo que quien lo escribió puede entender y corregir: 400 con este mismo mensaje. */
public class RejectedInputException extends RuntimeException {
    public RejectedInputException(String message) { super(message); }
}
