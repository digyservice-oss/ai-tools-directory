// PolicyDesk settings for this copy of the app.
window.PD_CONFIG = {
  APP_NAME: 'PolicyDesk',
  // Your WhatsApp number (10 digits). Agents tap it to buy or renew a license.
  SELLER_WHATSAPP: '9891873390',
  SELLER_NAME: 'PolicyDesk Support',
  // License price shown to agents (in rupees). One plan: Lifetime.
  PRICES: { lifetime: 4999 },
  // Google Drive option: OAuth Client ID from Google Cloud Console (Web application). Empty = option hidden.
  GOOGLE_CLIENT_ID: '',
  // Optional: pre-fill an agency's own Supabase project for the "My own cloud" option (normally empty).
  CLOUD_URL: '',
  CLOUD_KEY: '',
  // Checks license codes. Pairs with the private key inside seller-only/license-maker.html. Do not change.
  LICENSE_PUBLIC_KEY: {"x":"DByLKyXFIEzYB8AwGVWGmi7131AshfqyeMnAN0bG13o","y":"BtDMuNEf481z_loEECyqPYYk4t9thhxu9pWsvMvp-Zo"}
};
