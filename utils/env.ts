import dotenv from 'dotenv';

dotenv.config();

function readOptional(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

function requiredValue(name: string): string {
  const value = readOptional(name);
  if (!value) {
    throw new Error(`${name} is required. Set it in .env or the process environment.`);
  }
  return value;
}

function validateBaseUrl(value: string): string {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new Error('BASE_URL must be a valid HTTP or HTTPS URL.');
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('BASE_URL must use HTTP or HTTPS.');
  }

  return url.toString();
}

const baseUrl = requiredValue('BASE_URL');

function deriveApiOrigin(value: string): string {
  const url = new URL(validateBaseUrl(value));
  const hostname = url.hostname.replace(/^www\./, '');
  return `${url.protocol}//api.${hostname}`;
}

export const env = {
  BASE_URL: validateBaseUrl(baseUrl),
  USER_EMAIL: readOptional('USER_EMAIL'),
  USER_PASSWORD: readOptional('USER_PASSWORD'),
  CHECKOUT_EMAIL: readOptional('CHECKOUT_EMAIL'),
  CHECKOUT_PASSWORD: readOptional('CHECKOUT_PASSWORD'),
} as const;

export const apiOrigin = deriveApiOrigin(env.BASE_URL);

export function requireUserCredentials(): { email: string; password: string } {
  if (!env.USER_EMAIL || !env.USER_PASSWORD) {
    throw new Error('USER_EMAIL and USER_PASSWORD are required for user-authenticated tests.');
  }

  return {
    email: env.USER_EMAIL,
    password: env.USER_PASSWORD,
  };
}

export function requireCheckoutCredentials(): { email: string; password: string } {
  if (!env.CHECKOUT_EMAIL || !env.CHECKOUT_PASSWORD) {
    throw new Error('CHECKOUT_EMAIL and CHECKOUT_PASSWORD are required for checkout tests.');
  }

  return {
    email: env.CHECKOUT_EMAIL,
    password: env.CHECKOUT_PASSWORD,
  };
}
