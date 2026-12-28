package com.campusride.userauth.domain.exception;

public class WrongPasswordException extends RuntimeException {
    public WrongPasswordException() { super("Mot de passe actuel incorrect"); }
}
