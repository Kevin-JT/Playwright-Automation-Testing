export const authTestData = {
  login: {
    validFormatEmail: 'order10-format@example.com',
    invalidEmail: 'not-an-email',
    syntheticPassword: 'syntheticpass',
    shortPassword: 'ab',
    longPassword: 'a'.repeat(41),
  },
  invalidCredentials: [
    {
      label: 'synthetic-unknown-email',
      email: 'synthetic-unknown-order10@example.com',
      password: 'WrongPass123!',
    },
    {
      label: 'synthetic-valid-format-email',
      email: 'synthetic-valid-format-order10@example.com',
      password: 'WrongPass123!',
    },
  ],
  registration: {
    validFirstName: 'Order',
    validLastName: 'Tester',
    invalidDob: '2020/01/01',
    country: 'US',
    invalidPostalCode: 'abc',
    invalidPhone: 'abc123',
    numericShortPhone: '1',
    invalidEmail: 'not-an-email',
    weakPasswords: [
      {
        label: 'short',
        value: 'Ab1!xyz',
        expectedError: 'Password must be minimal 6 characters long.',
      },
      {
        label: 'missing uppercase',
        value: 'abcdefg1!',
        expectedError: 'Password can not include invalid characters.',
      },
      {
        label: 'missing lowercase',
        value: 'ABCDEFG1!',
        expectedError: 'Password can not include invalid characters.',
      },
      {
        label: 'missing number',
        value: 'Abcdefgh!',
        expectedError: 'Password can not include invalid characters.',
      },
      {
        label: 'missing symbol',
        value: 'Abcdefg12',
        expectedError: 'Password can not include invalid characters.',
      },
    ],
  },
  forgotPassword: {
    invalidEmail: 'not-an-email',
    mockFailureEmail: 'order10-nonuser@example.com',
    mockFailureMessage: 'Reset service temporarily unavailable',
  },
  protectedRoutes: [
    '/account/profile',
    '/account/favorites',
    '/account/invoices',
    '/admin/dashboard',
  ],
} as const;

export const languageTestData = {
  unsupported: 'xx',
  supported: 'de',
} as const;
