// Any setup scripts you might need go here

// Load .env files
import 'dotenv/config'

// Integration tests run against a separate, wipeable database.
if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL
}

// Tests never send real SMS, whatever `.env` says.
process.env.OTP_MODE = 'mock'
