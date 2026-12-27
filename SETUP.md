# My library: setup

The app is a website that installs on your iPad's Home Screen and works offline.
Books and reading data sync through the Google Drive of pauldlibrary@gmail.com.

## 1. Google Cloud (once, about 10 minutes)

Sign in to https://console.cloud.google.com as pauldlibrary@gmail.com.

1. Create a project named "My library".
2. APIs & Services > Library: search "Google Drive API" and press Enable.
3. APIs & Services > OAuth consent screen (Google Auth Platform):
   - App name "My library", support email pauldlibrary@gmail.com, audience External.
   - Data access: add the scopes `.../auth/drive` and `.../auth/drive.appdata`.
   - Audience: leave it in Testing and add pauldlibrary@gmail.com as a test user.
4. Clients > Create client > Web application, named "My library".
   - Authorized JavaScript origins: `https://thewolfofwaltham.github.io`
   - No redirect URIs are needed.
5. Copy the Client ID (it ends in `.apps.googleusercontent.com`).

Google will show an "unverified app" warning the first time you connect. That is expected for a
private app: choose Continue.

## 2. Client ID

The Client ID is in `config.js`, as `clientId:'...'`. It is not a secret.

## 3. On the iPad

Open the site in Safari, then Share > Add to Home Screen. Always open the library from that icon:
iPadOS can clear the saved data of websites you only visit in Safari.

Open each book once while online to keep it on the iPad for offline reading.
