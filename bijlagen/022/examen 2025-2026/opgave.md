## Git (2)

Werk in een Git repository. Hou duidelijke commits bij waarvoor de omschrijving bondig is en goed overeenstemt met wat gebeurt in de code. Je zou zeker één duidelijk aangeduide, werkende commit voor elke vraag moeten hebben. Voor de vraag rond backup vermijd je het archiefbestand zelf te committen, maar plaats je de instructie in een tekstbestand.

## Docker Compose (8)
Je moet een applicatie met ReactJS (de frontend), Express (de backend) en MongoDB (de database) opzetten.

De frontend luistert op poort 3000. Je zou hem normaal starten met `npm start`. Dit is getest met de `node:lts-buster` image. De backend luistert ook op poort 3000. Je zou hem normaal starten met `npm run dev`. Dit is getest met de `node:lts-buster-slim` image. De database veronderstelt dat data persistent kan worden opgeslagen in `/data/db` en je gebruikt hiervoor een **volume**. Dit is getest met versie 4.2.0 van MongoDB.

Je zorgt best dat de frontend container pas start wanneer de backend container al gestart is en je zorgt ook dat de backend container pas start wanneer de database container al gestart is.

Als alles in orde is, zou je de applicatie moeten kunnen stoppen en starten en zien dat je TODO-items bewaard blijven.

## Data backup (2)
Maak een backup van je datavolume als archiefbestand en noem het `tododata.tar` (of `tododata.tar.gz` of `tododata.tar.xz` naargelang hoe je het aanpakt).

Zorg ervoor dat je archiefbestand niet in de commitgeschiedenis komt en zorg dat andere archiefbestanden ook nooit in de commitgeschiedenis kunnen komen.

## Traefik (8 punten)
Neem deze Express applicatie als vertrekpunt:

```javascript
const express = require('express')
const app = express()
const port = 3000

app.get('/', (req, res) => {
  res.send('Hello World!')
})

app.listen(port, () => {
  console.log(`Example app listening on port ${port}`)
})
```

Deploy deze (via een Docker Compose file) achter Traefik met volgende vereisten:

- Je zou de applicatie moeten kunnen bereiken via `/helloworld`, maar dat moet lukken **zonder** de Javascript code aan te passen.
- Zorg verder dat het enkel mogelijk is de site te bezoeken met een usernaam en wachtwoord `student` en `examenseptember`.
- Zorg ten slotte dat alle antwoorden die terugkomen van de site gecomprimeerd zijn door een extra middleware.

**Tip:** deze drie vereisten staan los van elkaar. Als één niet lukt, bekijk dan de volgende.
