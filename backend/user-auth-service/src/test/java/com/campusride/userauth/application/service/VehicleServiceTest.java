package com.campusride.userauth.application.service;

import com.campusride.userauth.application.port.in.AddVehicleCommand;
import com.campusride.userauth.application.port.in.UpdateVehicleCommand;
import com.campusride.userauth.application.port.out.UserRepositoryPort;
import com.campusride.userauth.domain.exception.PlateNumberAlreadyUsedException;
import com.campusride.userauth.domain.exception.UserBlockedException;
import com.campusride.userauth.domain.exception.UserNotFoundException;
import com.campusride.userauth.domain.exception.VehicleNotFoundException;
import com.campusride.userauth.domain.model.Profile;
import com.campusride.userauth.domain.model.Role;
import com.campusride.userauth.domain.model.User;
import com.campusride.userauth.domain.model.UserStatus;
import com.campusride.userauth.domain.model.Vehicle;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class VehicleServiceTest {

    private UserRepositoryPort users;
    private VehicleService service;

    @BeforeEach
    void setUp() {
        users = mock(UserRepositoryPort.class);
        service = new VehicleService(users);
    }

    private User userWithStatus(UserStatus status) {
        Profile profile = new Profile("p1", "Nour", "Nasfi", null, "ESPRIT", null, null);
        return new User("u1", "kc-1", "nour@esprit.tn", Role.USER, status, Instant.now(), profile);
    }

    private User activeUser() {
        return userWithStatus(UserStatus.ACTIVE);
    }

    private AddVehicleCommand addCommand() {
        return new AddVehicleCommand("Renault", "Clio", "rouge", "100 TUN 1", 4);
    }

    private UpdateVehicleCommand updateCommand(String plate, int seats) {
        return new UpdateVehicleCommand("Renault", "Clio", "bleu", plate, seats);
    }

    // ---------- ajout ----------

    @Test
    void addVehicle_savesTheVehicleAndTheUserBecomesADriver() {
        User user = activeUser();
        when(users.findById("u1")).thenReturn(Optional.of(user));

        Vehicle vehicle = service.addVehicle("u1", addCommand());

        assertNotNull(vehicle.getId());
        assertEquals("Renault", vehicle.getBrand());
        assertEquals("Clio", vehicle.getModel());
        assertEquals("100 TUN 1", vehicle.getPlateNumber());
        assertEquals(4, vehicle.getSeats());
        assertTrue(user.isDriver());
        verify(users).save(user);
    }

    @Test
    void addVehicle_plateAlreadyUsed_throwsAndSavesNothing() {
        User user = activeUser();
        when(users.findById("u1")).thenReturn(Optional.of(user));
        when(users.existsByPlateNumber("100 TUN 1")).thenReturn(true);

        assertThrows(PlateNumberAlreadyUsedException.class,
                () -> service.addVehicle("u1", addCommand()));

        assertFalse(user.isDriver());
        verify(users, never()).save(any(User.class));
    }

    @Test
    void addVehicle_blockedUser_throwsUserBlocked() {
        when(users.findById("u1")).thenReturn(Optional.of(userWithStatus(UserStatus.BLOCKED)));

        assertThrows(UserBlockedException.class, () -> service.addVehicle("u1", addCommand()));

        verify(users, never()).save(any(User.class));
    }

    @Test
    void addVehicle_unknownUser_throwsUserNotFound() {
        when(users.findById("zzz")).thenReturn(Optional.empty());

        assertThrows(UserNotFoundException.class, () -> service.addVehicle("zzz", addCommand()));

        verify(users, never()).save(any(User.class));
    }

    @Test
    void addVehicle_zeroSeats_isRejectedAndNothingIsSaved() {
        User user = activeUser();
        when(users.findById("u1")).thenReturn(Optional.of(user));
        AddVehicleCommand noSeat = new AddVehicleCommand("Renault", "Clio", "rouge", "100 TUN 1", 0);

        assertThrows(IllegalArgumentException.class, () -> service.addVehicle("u1", noSeat));

        assertFalse(user.isDriver());
        verify(users, never()).save(any(User.class));
    }

    // ---------- liste ----------

    @Test
    void listVehicles_returnsTheVehiclesOfTheUser() {
        User user = activeUser();
        user.addVehicle(new Vehicle("v1", "Renault", "Clio", "rouge", "100 TUN 1", 4));
        when(users.findById("u1")).thenReturn(Optional.of(user));

        List<Vehicle> vehicles = service.listVehicles("u1");

        assertEquals(1, vehicles.size());
        assertEquals("v1", vehicles.get(0).getId());
    }

    @Test
    void listVehicles_unknownUser_throwsUserNotFound() {
        when(users.findById("zzz")).thenReturn(Optional.empty());

        assertThrows(UserNotFoundException.class, () -> service.listVehicles("zzz"));
    }

    // ---------- modification ----------

    @Test
    void updateVehicle_replacesTheVehicleAndSaves() {
        User user = activeUser();
        user.addVehicle(new Vehicle("v1", "Renault", "Clio", "rouge", "100 TUN 1", 4));
        when(users.findById("u1")).thenReturn(Optional.of(user));

        Vehicle updated = service.updateVehicle("u1", "v1", updateCommand("100 TUN 1", 5));

        assertEquals("v1", updated.getId());
        assertEquals(5, updated.getSeats());
        assertEquals("bleu", updated.getColor());
        assertEquals(5, user.findVehicle("v1").orElseThrow().getSeats());
        verify(users).save(user);
    }

    @Test
    void updateVehicle_unknownVehicle_throwsVehicleNotFound() {
        when(users.findById("u1")).thenReturn(Optional.of(activeUser()));

        assertThrows(VehicleNotFoundException.class,
                () -> service.updateVehicle("u1", "zzz", updateCommand("100 TUN 1", 5)));

        verify(users, never()).save(any(User.class));
    }

    @Test
    void updateVehicle_plateUsedByAnotherVehicle_throwsPlateAlreadyUsed() {
        User user = activeUser();
        user.addVehicle(new Vehicle("v1", "Renault", "Clio", "rouge", "100 TUN 1", 4));
        when(users.findById("u1")).thenReturn(Optional.of(user));
        when(users.existsByPlateNumberExcludingVehicle("200 TUN 2", "v1")).thenReturn(true);

        assertThrows(PlateNumberAlreadyUsedException.class,
                () -> service.updateVehicle("u1", "v1", updateCommand("200 TUN 2", 4)));

        assertEquals("100 TUN 1", user.findVehicle("v1").orElseThrow().getPlateNumber());
        verify(users, never()).save(any(User.class));
    }

    @Test
    void updateVehicle_blockedUser_throwsUserBlocked() {
        when(users.findById("u1")).thenReturn(Optional.of(userWithStatus(UserStatus.BLOCKED)));

        assertThrows(UserBlockedException.class,
                () -> service.updateVehicle("u1", "v1", updateCommand("100 TUN 1", 5)));

        verify(users, never()).save(any(User.class));
    }

    // ---------- suppression ----------

    @Test
    void removeVehicle_removesTheVehicleAndSaves() {
        User user = activeUser();
        user.addVehicle(new Vehicle("v1", "Renault", "Clio", "rouge", "100 TUN 1", 4));
        when(users.findById("u1")).thenReturn(Optional.of(user));

        service.removeVehicle("u1", "v1");

        assertFalse(user.isDriver());
        verify(users).save(user);
    }

    @Test
    void removeVehicle_unknownVehicle_throwsVehicleNotFound() {
        when(users.findById("u1")).thenReturn(Optional.of(activeUser()));

        assertThrows(VehicleNotFoundException.class, () -> service.removeVehicle("u1", "zzz"));

        verify(users, never()).save(any(User.class));
    }
}