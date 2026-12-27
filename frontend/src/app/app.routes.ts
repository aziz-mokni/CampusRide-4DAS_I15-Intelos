import { Routes } from '@angular/router';
import { isId } from './core/api.models';
import { adminGuard, authGuard } from './core/auth';

export const routes: Routes = [
  // Public
  { path: '', pathMatch: 'full', loadComponent: () => import('./features/landing/landing').then((m) => m.Landing) },
  { path: 'unavailable', title: 'Service indisponible', loadComponent: () => import('./features/unavailable').then((m) => m.Unavailable) },

  // Everything else requires authentication (+ a USERS profile, see authGuard)
  {
    path: '',
    loadComponent: () => import('./layout/shell').then((m) => m.Shell),
    canMatch: [(_route, segments) => segments.every((s) => isId(s.path))], // ids end up in API paths
    canActivateChild: [authGuard],
    children: [
      { path: 'onboarding', title: 'Bienvenue', loadComponent: () => import('./features/account/onboarding').then((m) => m.Onboarding) },
      { path: 'sanction', title: 'Compte restreint', loadComponent: () => import('./features/reputation/sanction-page').then((m) => m.SanctionPage) },
      { path: 'profile', title: 'Mon profil', loadComponent: () => import('./features/account/profile').then((m) => m.ProfilePage) },
      { path: 'trips', title: 'Trajets', loadComponent: () => import('./features/trips/trip-list').then((m) => m.TripList) },
      { path: 'trips/new', title: 'Proposer un trajet', loadComponent: () => import('./features/trips/trip-form').then((m) => m.TripForm) },
      { path: 'trips/:id', title: 'Trajet', loadComponent: () => import('./features/trips/trip-detail').then((m) => m.TripDetail) },
      { path: 'trips/:id/edit', title: 'Modifier le trajet', loadComponent: () => import('./features/trips/trip-form').then((m) => m.TripForm) },
      { path: 'trips/:id/live', title: 'Trajet en cours', loadComponent: () => import('./features/live/trip-live').then((m) => m.TripLive) },
      { path: 'bookings', title: 'Mes réservations', loadComponent: () => import('./features/bookings/my-bookings').then((m) => m.MyBookings) },
      { path: 'users/:id', title: 'Profil', loadComponent: () => import('./features/reputation/user-profile').then((m) => m.UserProfile) },
      { path: 'notifications', title: 'Notifications', loadComponent: () => import('./features/notifications/notifications-page').then((m) => m.NotificationsPage) },
      { path: 'messages', title: 'Messages', loadComponent: () => import('./features/messages/conversations').then((m) => m.Conversations) },
      { path: 'messages/new', title: 'Nouvelle conversation', loadComponent: () => import('./features/messages/new-conversation').then((m) => m.NewConversation) },
      { path: 'messages/:id', title: 'Conversation', loadComponent: () => import('./features/messages/conversation').then((m) => m.ConversationPage) },
      { path: 'admin/bookings', title: 'Toutes les réservations', canActivate: [adminGuard], loadComponent: () => import('./features/bookings/admin-bookings').then((m) => m.AdminBookings) },
      { path: 'admin/users', title: 'Utilisateurs', canActivate: [adminGuard], loadComponent: () => import('./features/account/admin-users').then((m) => m.AdminUsers) },
      { path: 'admin/reports', title: 'Signalements', canActivate: [adminGuard], loadComponent: () => import('./features/reputation/admin-reports').then((m) => m.AdminReports) },
    ],
  },
  { path: '**', redirectTo: '' },
];
