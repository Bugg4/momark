---
titolo: Documento di prova
momark:
  justify: true
  heading-numbering: 1.2.3
  heading-numbering-from: 2
---

# Documento di prova

Mostra tutto quello che MoMark sa fare. Si apre da solo con `pnpm dev` e `pnpm start`.

[toc]

## Caratteri nascosti

Metti il cursore su un ti  tolo[^1]: a sinistra compare il suo `#`, e il testo non si sposta.

Succede lo stesso, <ins>appena</ins> sopra la riga, con **grassetto**, *corsivo*, ~~barrato~~, <ins>sottolineato</ins>, `codice`, ***grassetto corsivo***, **grassetto con *corsivo* dentro** e un [collegamento](https://commonmark.org).

Prova anche a scrivere: `## ` all'inizio di una riga vuota, oppure `**parola**`.

### Titolo di livello 3

#### Titolo di livello 4

##### Titolo di livello 5

###### Titolo di livello 6

## Indice

Il pannello a sinistra segue i titoli mentre scrivi. Cosa elencare si sceglie nelle impostazioni: l'ingranaggio in alto a destra, o Ctrl+virgola.

I numeri dei titoli sono **automatici**: non fanno ~~`parte`~~ del testo. Si scelgono, o si tolgono, nelle impostazioni.

Lì ci sono anche il carattere del documento, fra quelli del computer, e il testo giustificato. Le scelte sotto “Questo documento” restano salvate in cima al file.

<!-- omit from toc -->
### Questo titolo è escluso

Ha il segno ⊘ e non compare nell'indice. Clic destro sul titolo per includerlo di nuovo.

## Elenchi

- Primo
- Secondo
  - Annidato
  - Ancora
    - Più in fondo

1. Uno
2. Due
3. Tre

* [x] Fatto
* [ ] Da fare (clicca sulla casella)

## Citazioni e codice

> Una citazione con del **grassetto**.
>
> > E una dentro l'altra.

```js
// Il cursore qui mostra anche il linguaggio
const saluto = 'Ciao'
```

---

!include [Tabelle](Tabelle.md)

## Immagini

Trascina l'angolo in basso a destra[^3] per ridimensionare; un doppio clic riporta alla dimensione originale.
L'etichetta si cambia con il clic destro. Con l'opzione “Includi le etichette delle immagini” compare nell'indice.

<img src="immagini/paesaggio.svg" alt="Un paesaggio verde" width="460">

## Collegamenti e note

Un indirizzo semplice: <https://commonmark.org>. Un [altro documento](libro.md), che si apre con Ctrl+clic. Una nota[^4]: se ne aggiungono altre con il clic destro.

## Capitoli importati

> [!NOTE]
> Nel sorgente c'è solo il riferimento al file. Un clic sul capitolo lo apre in una nuova scheda; Ctrl+W la chiude e torna qui. Il pannello a destra mostra l'albero dei documenti importati.

!include [Primo capitolo](capitoli/01-primo.md)

!include [Capitolo che ne importa un altro](capitoli/03-annidato.md)

Se un file non c'è, viene detto:

!include [Capitolo mancante](capitoli/non-esiste.md)

# ciao

!include [test](../../../downloads/test.md)



come va tutto 



Ctrl+a



| foto    | a     | b    |
| --- | --- | --- |
| <img src="images/prova-2.png" alt="prova-2" width="226">    | sad    | sad    |
| <img src="images/prova-1.png" alt="prova-1" width="231">    |     |     |



[^1]: rtret

[^3]: bho

[^4]: Ecco la nota.
