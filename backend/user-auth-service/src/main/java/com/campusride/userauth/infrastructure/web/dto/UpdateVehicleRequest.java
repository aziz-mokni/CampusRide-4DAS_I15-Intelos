package com.campusride.userauth.infrastructure.web.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record UpdateVehicleRequest(
        @NotBlank @Size(max = 255) String brand,
        @NotBlank @Size(max = 255) String model,
        @Size(max = 255) String color,
        @NotBlank @Size(max = 255) String plateNumber,
        @Min(1) @Max(9) int seats) {}
