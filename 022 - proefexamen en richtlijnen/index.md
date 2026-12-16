# Proefexamen en richtlijnen

---

## Docker images

- alles lokaal op eigen machine
- geëncrypteerde images, op voorhand te pullen
- op voorhand bepaalde documentatie
- eventuele NPM, PyPI,... ook in containervorm

note:

- "geëncrypteerde images": zoals `docker image save -o image.tar && gpg -c -o image.tar.gpg image.tar`
  - decrypteer via `gpg --no-symkey-cache -d image.tar.gpg > decrypted.tar`
  - laad terug in via `docker load decrypted.tar`
  - de passphrase wordt kort voor de start van het examen gegeven
  - **test op voorhand dat je al deze commando's kan runnen**
- dit verhindert massale `docker pull` tijdens het examen (en dus rate limiting)
- **belangrijk**: de geëncrypteerde images worden enkele dagen **voor** het examen online geplaatst, download ze al op voorhand

---

## Git tags

- een tag = een naam voor een commit
- tag je oplossingen `vraag1`, `vraag2`,...
  - `git commit -m "mijn oplossing"; git tag vraag1`
- oudere commit taggen: `git tag tagnaam commithash`
  - andere commando's: `git tag --help`

note:

- tags zijn verplicht, anders heel moeilijk te weten wat we moeten verbeteren
- tagnamen moeten kloppen, zie script

---

## script

```bash
#!/bin/bash

if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    echo "PROBLEEM: Huidige folder is geen repository!"
    exit 1
fi

tags=("vraag1" "vraag2" "vraag3" "vraag4" "vraag5")
for tag in "${tags[@]}"; do
    if git show-ref --verify --quiet "refs/tags/$tag"; then
        echo "OK: Tag '$tag' is aanwezig."
    else
        echo "PROBLEEM: Tag '$tag' ontbreekt."
        missing=1
    fi
done
```

note:

- geen variaties zoals `tag-1`, `tag1a`, `TAG1`,... ⇒ **run het script**
- geen tag, dan bestaat het niet
- indienen: zip de repo, inclusief .git-folder, na geslaagde `git clean`

---

## Documentatie

- open boek met "allow list"
  - volledige lijst op toets.ap.be
  - slides, `--help`, Traefik documentatie, Docker Hub pagina's, "domme" editor plugins
  - documentatie van relevante Github Actions, *niet* de site met concepten
  - *geen* Docker docs
  - geen labo's, oefeningen, oude examens
- rate limiting op Docker Hub
  - pagina's op voorhand voorzien

---

## Te kennen

alles behalve sandboxes en monitoring

---

- voorbeeldvragen in bijlagefolder
  - vak cloudsystemen sluit heel nauw aan qua inhoud
- het vak is doorheen de jaren aangepast
- vragen zijn indicatief, vorige slide impliceert mogelijk andere onderwerpen
