package com.campusride.trip.presentation.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** Campus is optional (stored as "" when absent). Coordinates are optional (WGS84), but must come as a pair. */
public record CreateLocationRequest(
        @Size(max = 255) @Pattern(regexp = NO_HTML, message = NO_HTML_MESSAGE) String campus,
        @NotBlank @Size(max = 255) @Pattern(regexp = NO_HTML, message = NO_HTML_MESSAGE) String ville,
        @NotBlank @Size(max = 255) @Pattern(regexp = NO_HTML, message = NO_HTML_MESSAGE) String adresse,
        @DecimalMin("-90") @DecimalMax("90") Double latitude,
        @DecimalMin("-180") @DecimalMax("180") Double longitude
) {
    /** These names are shown to every user, including on the map: no markup. */
    private static final String NO_HTML = "[^<>]*";
    private static final String NO_HTML_MESSAGE = "ne doit pas contenir < ou >";
}
