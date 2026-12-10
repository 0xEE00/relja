# relja
Relja - brzo belezenje podoja i sna

## Google tabela (Apps Script)

Podaci se sinhronizuju sa Google tabelom preko skripte `apps-script/Code.gs`, objavljene kao web app
(Execute as "Me", Who has access "Anyone"). Porodični kod i ID tabele nisu u repou.

Jednokratno podešavanje:

1. Otvori projekat skripte na script.google.com, pa levo **Project Settings**.
2. U delu **Script Properties** dodaj dve stavke i sačuvaj ih:
   - `KEY` – porodični kod
   - `SHEET_ID` – ID Google tabele

Objava nove verzije skripte:

1. U editoru zameni ceo sadržaj fajla `Code.gs` sadržajem `apps-script/Code.gs` i sačuvaj.
2. **Deploy → Manage deployments**, izaberi postojeću objavu, **Edit**, u polju **Version** izaberi **New version**, pa **Deploy**.
   Ne biraj „New deployment", jer bi se promenila adresa koju aplikacija koristi.

Pre objave skripte sa merenjima otvori aplikaciju dva puta na svakom telefonu, da svi pređu na novu verziju;
telefon koji bi ostao na staroj verziji mogao bi kasnije da vrati merenje obrisano na drugom telefonu.
Kolone I i J tabele rezervisane su za težinu i visinu. Ako status u aplikaciji kaže „Skripta tabele nije podešena",
nedostaju Script Properties.

Aplikacija šalje merenja (težina, visina) samo skripti koja javi verziju 2 ili veću. Dok je objavljena starija
skripta, merenja ostaju na telefonu, pa redosled objave aplikacije i skripte nije bitan.

## Testovi

Testovi prihvatanja (ATDD) pokreću `index.html` u jsdom-u i rade kroz interfejs, bez pregledača.
Testovi sinhronizacije izvršavaju i `apps-script/Code.gs`, nad lažnom tabelom u memoriji:

```
npm install
npm test
```

Novi zahtev ide ovim redom: issue sa kriterijumima prihvatanja, grana, testovi koji padaju, razvoj dok ne prođu, PR.
