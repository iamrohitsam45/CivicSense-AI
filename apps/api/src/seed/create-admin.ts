import { connectDb, disconnectDb } from '../db/connect';
import { User } from '../db/models';
import { email as emailSchema, password as passwordSchema } from '@civicsense/validation';
import { hashPassword } from '../modules/auth.service';

/** Creates the first super administrator. Reads ADMIN_EMAIL and ADMIN_PASSWORD so the password stays out of shell history files. */
const email = emailSchema.parse(process.env.ADMIN_EMAIL);
const password = passwordSchema.parse(process.env.ADMIN_PASSWORD);
await connectDb();
await User.create({ name: 'Super Administrator', email, role: 'SUPER_ADMIN', passwordHash: await hashPassword(password) });
console.log(`Created super administrator ${email}`);
await disconnectDb();
