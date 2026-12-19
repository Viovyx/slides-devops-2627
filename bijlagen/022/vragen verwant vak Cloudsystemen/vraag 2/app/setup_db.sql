CREATE DATABASE if not exists pet_sitting_service;

USE pet_sitting_service;

CREATE TABLE if not exists Customers (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) not null,
    email VARCHAR(100) UNIQUE not null,
    phone VARCHAR(20) not null,
    city VARCHAR(100) not null,
    street VARCHAR(100) not null,
    building VARCHAR(20) not null,
    encoded_password VARCHAR(100) not null,
    latest_activity DATETIME not null,
    email_verified BOOLEAN DEFAULT FALSE,
    verification_token TEXT not null
);

CREATE TABLE if not exists Appointments (
    id INT AUTO_INCREMENT PRIMARY KEY,
    customers_id int null, -- nullable because appointments need to be retained for bookkeeping
    email VARCHAR(100) null, -- only required in case customer account is removed
    start_date date not null,
    details text not null,
    -- 5, of which two follow point
    -- null because amount may be TBD
    amount decimal(5,2) unsigned null,
    payment_registered boolean default false not null,
    FOREIGN KEY (customers_id) REFERENCES Customers(id) ON DELETE SET NULL
);

CREATE  OR REPLACE VIEW `Opdrachten` AS
select
  Appointments.id as 'ID opdracht',
  coalesce(Appointments.email, Customers.email) as 'E-mailadres klant',
  start_date as 'Startdatum',
  details,
  coalesce(amount, 'Nog geen bedrag vastgelegd') as 'Bedrag',
  if (Appointments.payment_registered,'Betaling geregistreerd','Betaling nog niet ontvangen') AS `Status betaling`
from Appointments inner join Customers on customers_id = Customers.id
order by start_date;;

DELIMITER $$
USE `pet_sitting_service`$$
CREATE PROCEDURE if not exists `LegBedragVast` (in opdracht int, in bedrag decimal(5,2))
BEGIN
  declare alreadyPaid bool default false;
  select payment_registered from Appointments where id = opdracht into alreadyPaid;
  if alreadyPaid
  then signal sqlstate '45000' set message_text = 'Opdracht was al betaald.';
  end if;
  update Appointments
  set amount = bedrag
  where id = opdracht;
END$$
DELIMITER ;

DELIMITER $$
USE `pet_sitting_service`$$
CREATE PROCEDURE if not exists `RegistreerBetaling`(in opdracht int)
BEGIN
  declare assignmentAmount decimal(5,2) default null;
  select amount from Appointments where id = opdracht into assignmentAmount;
  if assignmentAmount is null
  then signal sqlstate '45000' set message_text = 'Bedrag voor deze opdracht is nog niet vastgelegd, dat moet eerst.';
  end if;
  update Appointments
  set payment_registered = 1
  where id = opdracht;
END$$

DELIMITER ;
