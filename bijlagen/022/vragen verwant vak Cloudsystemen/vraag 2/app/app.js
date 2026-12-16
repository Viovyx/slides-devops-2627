import express from 'express';
import bodyParser from 'body-parser';
import nodemailer from 'nodemailer';
import mariadb from 'mariadb';
import session, { MemoryStore } from 'express-session';
import MySQLStore from 'express-mysql-session';
import { DateTime } from 'luxon';
import { argon2id, argon2Verify } from "hash-wasm";
import crypto from 'crypto';
import 'express-async-errors';

const app = express();
const port = process.env.PORT ?? 3000;
const BASE_DOMAIN = process.env.BASE_DOMAIN ?? (console.log("Missing BASE_DOMAIN") || exit(1));
const EMAIL_HOST = process.env.EMAIL_HOST ?? (console.log("Missing EMAIL_HOST") || exit(1));
const EMAIL_USER = process.env.EMAIL_USER ?? (console.log("Missing EMAIL_USER") || exit(1));
const EMAIL_PASSWORD = process.env.EMAIL_PASSWORD ?? (console.log("Missing EMAIL_PASSWORD") || exit(1));
const EMAIL_PORT = parseInt(process.env.EMAIL_PORT) ?? (console.log("Missing EMAIL_PORT") || exit(1));
const DB_HOST = process.env.DB_HOST ?? (console.log("Missing DB_HOST") || exit(1));
const DB_USER = process.env.DB_USER ?? (console.log("Missing DB_USER") || exit(1));
const DB_PASSWORD = process.env.DB_PASSWORD ?? (console.log("Missing DB_PASSWORD") || exit(1));
const DB_NAME = process.env.DB_NAME ?? (console.log("Missing DB_NAME") || exit(1));
const DB_PORT = process.env.DB_PORT ?? (console.log("Missing DB_PORT") || exit(1));
const SESSION_SECRET = process.env.SESSION_SECRET ?? (console.log("Missing SESSION_SECRET") || exit(1));
const EXECUTION_ENVIRONMENT = process.env.EXECUTION_ENVIRONMENT ?? (console.log("Missing EXECUTION_ENVIRONMENT") || exit(1));
if (!["development", "production"].includes(EXECUTION_ENVIRONMENT)) {
    console.log(`Invalid execution environment: ${EXECUTION_ENVIRONMENT}`);
    exit(1);
}

function evaluatePasswordStrength(password) {
    let strength = 0;
    if (password.length >= 8) strength++;
    if (/[A-Z]/.test(password)) strength++;
    if (/[a-z]/.test(password)) strength++;
    if (/[0-9]/.test(password)) strength++;
    if (/[^A-Za-z0-9]/.test(password)) strength++;
    return strength;
}

function formatBelgianDate(date) {
    const d = new Date(date);
    let day = d.getDate();
    let month = d.getMonth() + 1;
    const year = d.getFullYear();

    if (day < 10) {
        day = '0' + day;
    }
    if (month < 10) {
        month = '0' + month;
    }
    return `${day}/${month}/${year}`;
}

function generateRandomString(length) {
    const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let result = '';
    const charactersLength = characters.length;
    for (let i = 0; i < length; i++) {
        result += characters.charAt(Math.floor(Math.random() * charactersLength));
    }
    return result;
}

app.use(bodyParser.urlencoded({ extended: true }));
app.set('view engine', 'ejs');
app.use(express.static('public'));
let sessionStore = new MemoryStore();
if (EXECUTION_ENVIRONMENT === "production") {
    sessionStore = new MySQLStore({
        host: DB_HOST,
        port: DB_PORT,
        user: DB_USER,
        password: DB_PASSWORD,
        database: DB_NAME
    });
}

// TODO: toestemming vragen om cookie te bewaren!
app.use(session({
    secret: SESSION_SECRET,
    // using express-mysql-session for production
    // and in that context, resave should be false
    resave: (EXECUTION_ENVIRONMENT !== "production"),
    saveUninitialized: false,
    store: sessionStore,
    cookie: {
        sameSite: 'lax',
        httpOnly: true,
        secure: (EXECUTION_ENVIRONMENT == "production"),
        // using maxAge in part for login, in part to simplify tracking latest_activity column in Customers
        maxAge: 1000 * 60 * 60 * 24 * 180
    }
}));

const pool = mariadb.createPool({
    host: DB_HOST,
    user: DB_USER,
    password: DB_PASSWORD,
    database: DB_NAME
});

// track latest activity via middleware
app.use(updateLatestActivity);

app.get('/', (req, res) => {
    // TODO: beter hernoemen?
    res.render('landing', {
        loggedInAs: req.session?.userId
    });
});

app.get('/login', (req, res) => {
    res.render('login', {});
});

app.get('/2factorlogin', (req, res) => {
    res.render('2factorlogin', { email: req.session?.unconfirmedEmail });
});

app.get('/logout', (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            res.status(500).send("Er liep iets mis bij het verwijderen van de sessie. Contacteer de beheerder als u problemen ondervindt op de website.");
        }
        else {
            res.redirect('/');
        }
    });
});

app.post('/delete-profile', async (req, res) => {
    if (req.session.userId) {
        let conn;
        try {
            conn = await pool.getConnection();
            await conn.beginTransaction();
            await conn.query('UPDATE Customers INNER JOIN Appointments on Customers.id = Appointments.customers_id SET Appointments.email = Customers.email');
            await conn.query('DELETE FROM Customers WHERE email = ?', [req.session.email]);
            await conn.commit();
            req.session.destroy((err) => {
                if (err) {
                    console.debug(err);
                    res.status(500).send("Er liep iets mis bij het verwijderen van de sessie. Contacteer de beheerder als u problemen ondervindt op de website.");
                }
                else {
                    res.redirect('/');
                }
            });

        }
        catch (err) {
            await conn.rollback();
            res.status(500).send("Er liep iets mis in het wissen van het profiel. Gelieve de beheerder te contacteren.");
        }
        finally {
            conn?.end();
        }
    }
    else {
        res.status(403).send("Je moet ingelogd zijn om een account te kunnen wissen.");
    }
});

app.post('/login', async (req, res) => {
    const { email, password } = req.body;
    let conn;
    try {
        conn = await pool.getConnection();
        const currentTime = Date.now();
        const datetime = DateTime.fromMillis(currentTime, { zone: 'Europe/Brussels' }).toFormat('yyyy-MM-dd HH:mm:ss');
        const userData = await conn.query('SELECT id, name, email, email_verified, encoded_password from Customers WHERE email = ?', [email]);
        if (userData && userData.length > 0) {
            if (userData.length === 1) {
                const singleUserData = userData[0];
                if (!singleUserData.email_verified) {
                    res.status(400).send('Deze account is nog niet bevestigd.');
                }
                else {
                    const passwordMatch = await argon2Verify({ password, hash: singleUserData.encoded_password });
                    if (passwordMatch) {
                        // latest activity is handled by middleware
                        const randomVerificationToken = generateRandomString(7);
                        req.session.unconfirmedUserId = singleUserData.id;
                        req.session.loginVerificationToken = randomVerificationToken;
                        req.session.unconfirmedEmail = singleUserData.email;
                        req.session.unconfirmedName = singleUserData.name;
                        let transporter = nodemailer.createTransport({
                            host: EMAIL_HOST,
                            port: EMAIL_PORT,
                            secure: false,
                            auth: {
                                user: EMAIL_USER,
                                pass: EMAIL_PASSWORD
                            }
                        });
                        let mailOptions = {
                            from: EMAIL_USER,
                            to: email,
                            subject: '2-factor authenticatie',
                            text: `Je hebt je aangemeld bij de dierenoppas. Om veiligheidsredenen moet je onderstaande code ingeven voor je verder kan:\n\n${randomVerificationToken}`
                        };
                        transporter.sendMail(mailOptions, (error, info) => {
                            if (error) {
                                return console.log(error);
                            }
                            console.log('Email sent: ' + info.response);
                        });
                        res.redirect('/2factorlogin');
                    }
                    else {
                        res.status(403).send('Wachtwoord klopt niet.');
                    }
                }
            }
            else {
                res.status(500).send('Gebruikersdata is niet uniek. Dit zou niet mogen gebeuren. Verwittig de beheerder.');
            }
        }
        else {
            res.status(403).send('Geen overeenkomstige gebruikersdata gevonden.');
        }
    } catch (err) {
        res.status(500).send('Probleem bij het verbinden met de database. Probeer later opnieuw. Verwittig de beheerder als het probleem blijft aanhouden.');
    }
    finally {
        conn?.end();
    }
});

app.post('/2factorlogin', async (req, res) => {
    const { twofactorcode } = req.body;
    if (twofactorcode && req.session?.loginVerificationToken === twofactorcode.trim()) {
        console.log("deze gegevens worden overgenomen:");
        console.debug(req.session);
        req.session.userId = req.session.unconfirmedUserId;
        req.session.email = req.session.unconfirmedEmail;
        req.session.name = req.session.unconfirmedName;
        req.session.unconfirmedUserId = null;
        req.session.unconfirmedEmail = null;
        req.session.unconfirmedName = null;
        req.session.loginVerificationToken = null;
        console.log("dan hebben we nu:");
        console.debug(req.session);
        res.redirect("/");
    }
    else {
        res.status(403).send("De code die je hebt ingevoerd is niet wat we verwacht hadden...");
    }
});


app.get('/register', (req, res) => {
    if (!req.session.userId) {
        res.render('register');
    }
    else {
        res.status(400).send("Je bent al aangemeld.");
    }
});

app.post('/register', async (req, res) => {
    const { name, email, phone, password, city, street, building } = req.body;
    const passwordStrength = evaluatePasswordStrength(password);
    const acceptCookies = req.body['accept-cookies'];
    if (acceptCookies && passwordStrength >= 4) {
        let conn;
        try {
            conn = await pool.getConnection();
            const currentTime = Date.now();
            const datetime = DateTime.fromMillis(currentTime, { zone: 'Europe/Brussels' }).toFormat('yyyy-MM-dd HH:mm:ss');
            const salt = crypto.getRandomValues(new Uint8Array(16));
            const encodedPassword = await argon2id({
                password,
                salt,
                parallelism: 1,
                iterations: 3,
                memorySize: 2 ** 16,
                hashLength: 32,
                outputType: 'encoded',
            });
            const verificationToken = crypto.randomBytes(32).toString('base64');
            await conn.query('INSERT INTO Customers (name, email, encoded_password, latest_activity, phone, city, street, building, email_verified, verification_token) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [name, email, encodedPassword, datetime, phone, city, street, building, false, verificationToken]);
            conn.end();
            let transporter = nodemailer.createTransport({
                host: EMAIL_HOST,
                port: EMAIL_PORT,
                secure: false,
                auth: {
                    user: EMAIL_USER,
                    pass: EMAIL_PASSWORD
                }
            });
            const uri = `${BASE_DOMAIN}/verify-email?email=${encodeURIComponent(email)}&token=${encodeURIComponent(verificationToken)}`;
            let mailOptions = {
                from: EMAIL_USER,
                to: email,
                subject: 'Bevestiging e-mailadres',
                text: `Gelieve je e-mail te bevestigen via volgende link: ${uri}`
            };
            transporter.sendMail(mailOptions, (error, info) => {
                if (error) {
                    return console.log(error);
                }
                console.log('Email sent: ' + info.response);
            });

            res.send('Geregistreerd! Gelieve nog te bevestigen via de link in je mailbox.');
        } catch (err) {
            console.debug(err);
            res.status(500).send('Error registering user.');
        }
        finally {
            conn?.end();
        }
    }
    else {
        res.status(400).send('Je hebt geen cookies aanvaard of je wachtwoord was niet sterk genoeg.');
    }
});

app.get('/verify-email', async (req, res) => {
    const { email, token } = req.query;
    console.debug({ email, token });
    let conn;
    try {
        conn = await pool.getConnection();
        const queryResult = await conn.query('UPDATE Customers SET email_verified = ? WHERE email = ? AND verification_token = ?', [true, email, token]);
        if (queryResult.affectedRows > 0) {
            res.send('Email bevestigd! Je kan nu een afspraak boeken.');
        }
        else {
            res.status(403).send('Combinatie e-mail en token werd niet teruggevonden.');
        }
    } catch (err) {
        res.status(500).send('Error verifying email.');
    }
    finally {
        conn?.end();
    }
});

// Appointment form
app.get('/book-appointment', (req, res) => {
    if (req.session.userId) {
        res.render('appointment', { loggedInAs: req.session?.userId });
    }
    else {
        res.status(403).send("Je moet ingelogd zijn om afspraken te kunnen maken.");
    }
});

app.post('/book-appointment', async (req, res) => {
    const { userId } = req.session;
    if (!userId) {
        res.status(403).send("Je moet ingelogd zijn om een afspraak te kunnen maken.");
    }
    else {
        const { startDate, details } = req.body;
        let conn;
        try {
            conn = await pool.getConnection();
            await conn.query('INSERT INTO Appointments (customers_id, start_date, details) VALUES (?, ?, ?)', [userId, startDate, details]);
            conn.end();
            // TODO: flash message tonen en redirecten naar pagina met klantgegevens?
            res.redirect("/customer-data");
        } catch (err) {
            res.status(500).send('Error booking appointment.');
        }
        finally {
            conn?.end();
        }
    }
});

app.get('/customer-data', async (req, res) => {
    if (req.session.userId) {
        const conn = await pool.getConnection();
        const appointments = await conn.query('SELECT start_date, details, amount, payment_registered from Appointments where customers_id = ?', [req.session.userId]);
        console.debug(appointments);
        res.render('customer-data', {
            email: req.session?.email,
            name: req.session?.name,
            appointments: appointments.map((appointment) => {
                return {
                    ...appointment,
                    amount: appointment.amount ?? "nog in te vullen",
                    payment_received: appointment.payment_received ? "ja" : "neen",
                    start_date: formatBelgianDate(appointment.start_date)
                }
            }),
            loggedInAs: req.session?.userId
        });
    }
    else {
        res.status(403).send("Log in om deze pagina te kunnen bekijken.");
    }
});

app.post('/customer-data', async (req, res) => {
    if (req.session.userId) {
        const { email, name, oldPassword, newPassword } = req.body;
        let conn;
        try {
            conn = await pool.getConnection();
            const userData = await conn.query('SELECT id, name, email, email_verified, encoded_password from Customers WHERE email = ?', [email]);
            if (userData && userData.length > 0) {
                if (userData.length === 1) {
                    const singleUserData = userData[0];
                    const passwordMatch = await argon2Verify({ oldPassword, hash: singleUserData.encoded_password });
                    if (passwordMatch) {
                        if (evaluatePasswordStrength(newPassword) >= 4) {
                            const newEncodedPassword = await argon2id({
                                newPassword,
                                salt,
                                parallelism: 1,
                                iterations: 3,
                                memorySize: 2 ** 16,
                                hashLength: 32,
                                outputType: 'encoded',
                            });
                            await conn.query('UPDATE Customers SET name = ?, encoded_password = ? WHERE email = ?', [name, newEncodedPassword, email]);
                            res.redirect("/");
                        }
                        else {
                            res.status(400).send("Nieuw wachtwoord is niet sterk genoeg.");
                        }
                    }
                    else {
                        res.status(403).send("Wachtwoord klopt niet.");
                    }
                }
            }
            conn.end();
            res.send('Customer data updated successfully!');
        } catch (err) {
            res.status(500).send('Error updating customer data.');
        }
        finally {
            conn?.end();
        }

    }
    else {
        res.status(403).send("Je moet ingelogd zijn om je data te kunnen aanpassen.");
    }
});

async function updateLatestActivity(req, res, next) {
    if (req.session?.userId) {
        let conn;
        try {
            conn = await pool.getConnection();
            const currentTime = Date.now();
            const datetime = DateTime.fromMillis(currentTime, { zone: 'Europe/Brussels' }).toFormat('yyyy-MM-dd HH:mm:ss');
            await conn.query('UPDATE Customers SET latest_activity = ? WHERE id = ?', [datetime, req.session.userId]);
        } catch (err) {
            console.error('Kon recentste activiteit niet bijhouden.', err);
        } finally {
            conn?.end();
        }
    }
    next();
}

app.use((err, req, res, next) => {
    console.error(err.stack);
    res.status(500).json({
        message: 'Onbekende fout',
        error: EXECUTION_ENVIRONMENT === 'production' ? null : err.message,
    });
});

app.listen(port, () => {
    console.log(`Server running at http://localhost:${port}`);
});
