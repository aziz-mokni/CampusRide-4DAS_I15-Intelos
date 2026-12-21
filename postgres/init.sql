-- Exécuté une seule fois, au premier démarrage (volume postgres_data vide).
-- Une base + un utilisateur propriétaire par microservice : chacun ne voit que la sienne.
CREATE USER users_svc   WITH PASSWORD 'users_svc';
CREATE USER trip_svc    WITH PASSWORD 'trip_svc';
CREATE USER booking_svc WITH PASSWORD 'booking_svc';

CREATE DATABASE campusride_users OWNER users_svc;
CREATE DATABASE trip_db          OWNER trip_svc;
CREATE DATABASE booking_db       OWNER booking_svc;

REVOKE ALL ON DATABASE campusride_users, trip_db, booking_db FROM PUBLIC;
