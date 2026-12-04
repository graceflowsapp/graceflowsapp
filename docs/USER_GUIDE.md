# GraceFlow — User Guide

GraceFlow is a church ministry scheduling app. It tells each servant when and where they serve, lets coordinators fill the schedule without clashes, and helps the church avoid burning out the same people.

Open it at **https://graceflow.id**. It runs in any phone or computer browser and can be installed like an app (see [Install the app](#install-the-app)).

---

## 1. Roles

Each person has one role per church. The menu (☰, top left) only shows the pages your role can use.

| Role | Who | Pages |
|---|---|---|
| **Servant** | Everyone who serves | Beranda, Jadwal, Ketersediaan, Profil |
| **Coordinator** | Leads one or more komisi (e.g. Musik, Multimedia) | Servant pages, plus **Atur Jadwal** and **Peran** |
| **Superadmin** | Church admin | All pages, plus **Admin** |

A person can belong to more than one church and switch between them from the menu.

---

## 2. Getting started

### Sign in
On the login page you can sign in with:
- **username + password**,
- **email + password**, or
- **Masuk dengan Google**.

### New here?
- **Join a church:** get the invite code or link from your church admin (for example `graceflow.id/mulai?kode=ABC123`). You join as a Servant, and the admin then assigns your komisi and posisi. Codes only work for a limited time, so ask for a new one if yours has expired.
- **Register a new church:** choose **Daftarkan gereja**. You become that church's Superadmin.

---

## 3. For every servant

### Beranda (Home)
- **Tugas berikutnya:** your next duty, with date, time, place and posisi.
- **Butuh pengganti:** duties where someone can't come and a replacement is needed. You can offer to take one.
- **Permintaan tukar jadwal:** swap requests sent to you, which you can accept or decline.
- **Servant care:** gentle reminders when you have been serving a lot. Rest matters too.

### Jadwal (Schedule)
- **Tugas terdekat:** your nearest duty.
- **Bulan ini:** all your duties this month.
- **Kalender:** tap a day to see every service and who is serving.
- **Riwayat pelayanan:** your past duties.

The sections open automatically when you have duties, and you can tap a header to open or close it.

On each duty you can respond:
- **Hadir:** you confirm you will come.
- **Berhalangan:** you can't come. Your coordinator is notified and the slot shows up as *Butuh pengganti*.

### Ketersediaan (Availability)
Tell your coordinator when you can and can't serve:
- **Status umum:** switch yourself OFF for a while (for example travel, exams or rest), with an optional reason and a date to turn back ON automatically.
- **Jadwal Ibadah:** each type of service (for example *Umum Pagi* or *Youth*) is a section you can open or close. Its header shows whether you're ON, how many dates are OFF and how many duties you have.
  - The **switch on the header** turns off the whole type, including services created later.
  - **Open the section** to see the next 8 weeks and switch off single dates you can't attend.
- **Peran:** open a komisi and tap a posisi to turn it ON or OFF.

Coordinators and Smart Fill respect these settings.

### Profil (Profile)
- **Ubah profil:** change your name and WhatsApp number. Tap the camera icon to change your photo.
- **Akun & login:**
  - **Username:** add one, or change it (your password is required).
  - **Kata sandi:** change your password (your old password is required).
  - **Email:** connect or change your email. A verification link is sent to the new address, and the old one keeps working until you click it.
  - **Google:** connect a Google account so *Masuk dengan Google* opens this same account, or disconnect it.
- **Statistik pelayanan:** how often you have served and your attendance confirmations.
- **Tampilan (Display):**
  - **Mode tampilan:** light, dark or follow the phone.
  - **Ukuran teks:** Kecil, Normal (default), Besar or Sangat besar.
  - **Bahasa:** Indonesia or English. Notifications also show in your language.
  - **Warna aksen:** the app's accent colour.

  These settings are saved on each device.
- **Keluar:** sign out.

---

## 4. For coordinators

### Atur Jadwal (Build the schedule)
1. Pick the **Komisi** from the dropdown at the top. Next to it, **Grup** manages saved groups of people who often serve together. If you coordinate more than one komisi, **Semua komisi** (the default) shows all of them together. Each service then has one block per komisi, and Smart Fill and the WhatsApp export cover them all.
2. Choose a service. Each service (for example Ibadah RBK or Ibadah PBK) is a section you can open or close. Its header shows how many slots are filled or empty, and inside are the komisi that serve in it. All sections start closed; tap one to open it.
3. Tap an empty posisi to pick a person. The list shows who is available and fits that posisi.
   - Tap 🔍 to search everyone in the komisi by name.
4. **Smart Fill** (for this date or the whole month) fills empty slots automatically. It shares duties fairly and skips people who are OFF or already serving at the same time.
5. Share the result:
   - **Ekspor ke WhatsApp:** copy a ready-made schedule message.
   - **Poster foto:** a schedule image to share.
   - **Latihan:** each komisi block in a service has a rehearsal button. It shows the time and place once set (for example *Latihan · Sab, 5 Des · 15:00 @ Aula*); tap it to set or change it.
6. **Formasi khusus** (special occasions only): when Admin marks a service with *Formasi khusus*, each komisi block gets an **Atur formasi** button. Add or remove posisi for that one service, for example *Singer 3* at Christmas. The komisi's normal posisi don't change. A posisi like *Singer 3* is offered to people allowed *Singer 1* or *Singer 2*.

GraceFlow warns you about clashes, such as one person in two places at the same time.

### Peran (Posisi & anggota)
Each of your komisi appears as a card.
- **Tap the card** to edit its posisi (for example Worship Leader, Singer 1, Keyboard). Hold and drag, or use the arrows, to set the order. The slots in Atur Jadwal follow this order. While typing a posisi name, suggestions from your church's existing posisi appear (and the next number, such as *Singer 3*).
- **Anggota** opens the member list:
  - search members by name;
  - **Tambah anggota** adds an existing church member to this komisi;
  - tap the posisi line under a name (for example *Keyboard, Gitar* or *Semua posisi*) to choose which posisi that person fills in this komisi. Atur Jadwal and Smart Fill only offer them for those posisi;
  - remove someone from the komisi. Their upcoming duties are kept.

New accounts are created by the Admin or through the invite code.

---

## 5. For superadmins (Admin page)

| Tab | What you do there |
|---|---|
| **Kalender** | Create and edit services: name, day, time, place, session, notes, prayer/briefing, **Label acara** (the event name everyone sees, e.g. *Natal*). Tick **Formasi khusus** for special occasions to change a komisi's posisi for that service only. **Jenis ibadah** manages the regular service types (e.g. *Umum 1*, *Umum 2*, *Youth*): their defaults fill in new services, and servants can switch a whole type OFF. The first time, tap **Buat & hubungkan otomatis** to create types from existing services (by name + session). |
| **Pelayan** | Manage servants: create accounts (with a starting password), set role (*Hak akses*), komisi and posisi, and activate or deactivate people. |
| **Komisi** | Create komisi, set name and colour, and sort their order. |
| **Gereja** | Church profile (name, city), church colour, and **Undang anggota**: the invite code is closed by default. Tap **Buka kode undangan** and choose 1 jam, 1 hari or 7 hari to open a fresh code. It closes by itself when the time is up, or tap **Tutup kode sekarang**. |

---

## 6. Install the app

- **Android / Chrome / Edge:** open **Profil → Pasang aplikasi**, or use *Install app* in the browser menu.
- **iPhone (Safari):** tap **Share → Add to Home Screen**. Profil shows the steps.

Once installed, GraceFlow opens full screen and the app shell works offline.

---

## 7. FAQ

**I can't see Atur Jadwal or Admin.**
Your role is Servant. Ask your church admin to change it.

**"Masuk dengan Google" created a new, empty account.**
That Google account wasn't connected to your existing login. Sign in with your username or email, then go to **Profil → Akun & login → Google → Hubungkan**.

**I forgot my password.**
There is no self-service reset yet. Ask your church admin for help. If you still remember it, you can change it any time in **Profil → Akun & login → Kata sandi**.

**Sign-in fails on graceflow.id but works on the .web.app address.**
Clear the site data for graceflow.id (or try a private window) and sign in again.

**Can other churches see our data?**
No. Each church's members, services and schedules are visible only to that church.
