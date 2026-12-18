# GitHub-vienti: LHE majanvaraus

Repo: https://github.com/Lansihollolaneramiehet/website

**Vie vain kehityshaaraan `feature/majan-varaus`, älä `main`-haaraan.** Paketti ei vielä ole tuotantotestattu eikä julkaisuvalmis.

## Tiedostot ja polut

| ZIP-paketin tiedosto | GitHubin polku |
|---|---|
| majan-varaus.html | majan-varaus.html |
| majan-kalenteri.js | majan-kalenteri.js |
| kasittele-varauksia.html | kasittele-varauksia.html |
| hyvaksy-varaus.html | hyvaksy-varaus.html |
| peru-varaus.html | peru-varaus.html |
| staticwebapp.config.json | staticwebapp.config.json |
| api/package.json | api/package.json |
| api/host.json | api/host.json |
| api/src/domain.js | api/src/domain.js |
| api/src/store.js | api/src/store.js |
| api/src/mail.js | api/src/mail.js |
| api/src/index.js | api/src/index.js |
| api/test/domain.test.js | api/test/domain.test.js |
| MAJANVARAUS-README.md | MAJANVARAUS-README.md |

## Rajat

- Älä kopioi ZIP-tiedostoa sellaisenaan repositoryyn, vaan vie sen sisältämät tiedostot yllä oleviin polkuihin.
- Älä muuta `.github/workflows/azure-static-web-apps-thankful-beach-07a5e3b1e.yml`-tiedostoa tai `main`-haaraa tässä vaiheessa.
- Älä lisää GitHubiin Azure Storage -yhteysmerkkijonoa, Graph-salaisuuksia, varmenteita tai tunnuksia.
- Älä anna Entran laajalle Mail.Send-sovellusoikeudelle admin consentia. Majanvarauksen lähetys laskutuspostilaatikosta tarvitsee oman rajatun oikeuden.
- Suvin jaetun laskutuspostilaatikon oikeudet ovat jo kunnossa, niitä ei tarkisteta uudelleen. Sovelluksen `maja-admin`-rooli on erillinen ja vielä määritettävä.
- Julkaisu ja E2E-testaus vasta kun sähköpostijono, varauslukitukset, roolit ja Graph-lähetys on korjattu ja testattu.
