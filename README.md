<<<<<<< HEAD
# DJ Night Backoffice

This backoffice uses Firebase Authentication for staff sign-in and Cloud Firestore for ticket orders. Payments are confirmed manually by hotel staff.

## Firebase setup

1. In Firebase Console, create or select a project and add a web app.
2. Enable **Authentication → Sign-in method → Email/Password** and create staff users under **Authentication → Users**.
3. Create a **Firestore Database**.
4. Publish the rules from [`firestore.rules`](./firestore.rules) in Firestore **Rules**.
5. For each staff user, copy their Authentication UID and create a document at `ticket_staff/{UID}` in Firestore (an empty document is sufficient). Only staff UIDs with a matching document can access bookings.
6. Create documents in the `ticket_bookings` collection using the existing order fields: `customer_name`, `email`, `phone`, `quantity`, `ticket_price`, `total_amount`, `status`, and `created_at`. Use a Firestore timestamp for `created_at`; the document ID is shown as the order ID.
7. Copy `.env.example` to `.env` and fill in the web app config values from **Project settings → General → Your apps**. Restart the dev server after changing `.env`.

The customer ticket website still uses Supabase, so its orders will not automatically appear in this Firebase dashboard. To share live orders, migrate that site to write to the same Firestore collection or move the existing orders into Firestore. Firebase web app config is intended for client apps; access to order data is protected by the Firestore rules. Never put a Firebase service-account key in this frontend.

## Run the apps

In this folder, run:

```powershell
npm install
npm run dev
```

The dashboard's Firebase Auth session is kept in memory and cleared when you log out or reload/close the tab. Staff can change only the `status` field on a ticket order.
=======
# dj-night-backoffice
>>>>>>> 5170a88206ce218c79729a0a1b57e445d68094a0
