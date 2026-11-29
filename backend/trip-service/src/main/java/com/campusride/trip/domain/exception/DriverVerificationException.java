package com.campusride.trip.domain.exception;

public class DriverVerificationException extends RuntimeException {
    public DriverVerificationException(String message, Throwable cause) {
        super(message, cause);
    }

    public DriverVerificationException(String message) {
        super(message);
    }
}
