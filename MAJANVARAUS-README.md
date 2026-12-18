# LHE Majanvaraus, toteutuskoodi

Yksi varauskohde: metsästysmaja ja sauna. Julkisella sivulla ei esitetä käsittelijän nimeä tai sisäistä päätöksentekoa. Varauspyynnön käsittelee hallitus; päätöksen kirjaa Suvi (suvi.julkunen@lansihollolaneramiehet.fi) henkilökohtaisella kirjautumisellaan. Ilmoitukset ja päätökset lähetetään jaetun laskutuspostilaatikon nimissä.

## Azure Static Web Apps

Sivuston juureen: `majan-varaus.html`, `majan-kalenteri.js`, `kasittele-varauksia.html`, `hyvaksy-varaus.html`, `peru-varaus.html`, `staticwebapp.config.json`. Azure Functions -hakemisto: `api/`.

Olemassa olevan GitHub Actions -workflow'n `api_location` pitää muuttaa arvoksi `api`. Azureen asetettavat salaisuudet: `TABLES_CONNECTION_STRING`, `PUBLIC_BASE_URL`, `GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID`, `GRAPH_CLIENT_SECRET`, `GRAPH_SENDER`. `GRAPH_SENDER` on aina `laskutus@lansihollolaneramiehet.fi`. Sovelluksen Mail.Send-oikeus on rajattava Exchange Application RBAC:llä laskutuspostilaatikkoon. Älä käytä LHE Jahti Mail Sender -sovellusta tai sen noreply-rajausta, äläkä hyväksy rajoittamatonta Entra Mail.Send -oikeutta.

Azure Static Web Appsin `maja-admin`-rooli myönnetään vain Suvin varmennetulle henkilökohtaiselle käyttäjäidentiteetille. Jaetun postilaatikon Full Access ei yksin anna sovelluksen admin-roolia.

## Rajapinnat

`GET /api/availability` palauttaa `{intervals:[{start,end,status}]}`. `POST /api/reservations` ottaa `{start,end,name,email,phone,party,notes}`. `GET /api/admin/reservations` ja `POST /api/admin/decision` ovat suojattuja. `GET /api/offer`, `POST /api/accept`, `GET /api/cancellation`, `POST /api/cancel` käyttävät kertakäyttöisten linkkien satunnaistunnuksia. Lähetysjono ja tarjousten vanhentuminen ovat ajastettuja Azure Functions -toimintoja.

## Testaus ja tunnetut riskit

`node --test api/test/*.test.js` testaa laskentasäännöt. Todellista Azure Table Storage -integraatiota tai Graph-lähetystä ei ole testattu. Azure Table -transaktioiden rajat ja ETag-kilpailutilanteet on testattava Azurite-/Azure-integraatiotesteillä. Graphin `sendMail` ei tarjoa idempotenssiavainta; jonon tilan tallennuksen epäonnistuminen voi aiheuttaa kaksoisviestin. Varmistettava myös oikea sähköpostiosoitteen omistus, julkisen lomakkeen bottisuojaus ja tietosuojaselosteen varausrekisteriosuus. Koodia ei tule julkaista tuotantoon ennen näitä tarkistuksia.


## Viimeisimmät backend-korjaukset (18.12.2026)

- Varausten päivitykset käyttävät Azure Table Storage -transaktioissa ETag-ehtoa (optimistinen lukitus), jotta kaksi samanaikaista hyväksyntää/peruutusta ei saa hiljaisesti ylikirjoittaa toisiaan.
- Token-sivuille on lisätty `no-referrer`-käytäntö.
- Sähköpostijonon käsittelijä varaa viestin ETagilla ennen Graph-kutsua. Epäselvä toimitus jää `sending`-tilaan; käsittelijä voi tarkistaa tilanteen suojatun `GET /api/admin/mail-queue` -rajapinnan kautta ja ratkaista sen `POST /api/admin/resolve-mail` -rajapinnalla. Manuaalinen uudelleenlähetys edellyttää toimituksen tarkistamista, eikä tapahdu automaattisesti.
- Aiemmin vahvistettuja Lihanjaon, Suvin ja LHE Jahdin asetuksia ei ole muutettu.

## Käyttöönoton todelliset esteet

- Tässä ympäristössä ei ole pääsyä Azure Table Storageen eikä laskutuspostilaatikon rajattuun Microsoft Graph Mail.Send -sovellusoikeuteen. **Täyttä E2E-testausta ei voi väittää tehdyksi.**
- Uutta backend-versiota ei ole viety GitHubiin; aiempi `feature/majan-varaus`-haaran commit `afae004` sisältää aiemman version. Muutoksia ei saa yhdistää tuotantoon ennen kuin backend ja sähköpostiasetukset ovat oikeasti testattu.
- Julkinen varauslomake tarvitsee ennen avaamista palvelinpuolisen bottisuojan/rajoituksen ja tietosuojaselosteen päivityksen.
- Sähköpostijonon manuaalisen selvityksen käyttöliittymä on vielä viimeisteltävä; suojattu API on toteutettu.
