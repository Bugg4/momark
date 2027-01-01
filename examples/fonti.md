# Un documento che sa quando non è più vero

Questo è il manuale di un piccolo bar. Alcune parti sono **collegate alla fonte** da cui sono state scritte: un listino, una configurazione, un programma. MoMark guarda quei file e, se dicono qualcosa di diverso, lo segnala qui accanto. Non cambia mai nulla da solo.

- **Linea grigia** a sinistra: il testo è d'accordo con la fonte.
- **Triangolo** a sinistra: la fonte è cambiata. Cliccalo per vedere com'era, com'è adesso e cosa puoi fare.
- **Da rivedere**, in basso a destra: li mostra uno dopo l'altro.

## Un numero che è cambiato

Il caffè è aumentato, ma qui c'è ancora il prezzo vecchio. MoMark trova il numero nella frase e propone quello nuovo: premi **Aggiorna**.

<!-- momark: source fonti/listino.md#L3 "- Caffè: 1,20 €" -->
Al banco un caffè costa 1,20 €, e si paga alla cassa prima di ordinare.

Funziona anche con un elenco intero, e con più numeri insieme.

<!-- momark: source fonti/macchina.ini#L2-L8 "[acqua]\ntemperatura = 91\npressione = 9\n\n[pulizia]\nogni_giorni = 2\nminuti = 10" -->
1. Accendi la macchina e aspetta che l'acqua arrivi a 91 gradi.
2. Controlla che la pressione sia 9.
3. A fine giornata, lascia agire il detergente per 10 minuti.

## Un testo da rileggere

Qui non c'è un numero da sostituire: a chi chiude il bar è stato dato un compito in più. MoMark non può sapere come riscrivere la frase, ma sa che va riletta. Premi **Modifica il testo**; quando è a posto, clicca di nuovo il triangolo e premi **Va bene così**.

<!-- momark: source fonti/turni.md#L4 "La sera chiude Luca, che conta la cassa." -->
Alla chiusura pensa Luca: prima di andare via conta l'incasso.

## Codice preso da un file

Questo è uguale al file, anche se lì si trova in un altro punto: conta cosa c'è scritto, non il numero di riga.

<!-- momark: source fonti/conto.py#L2-L3 -->
```python
def saluta(nome):
    return f"Buongiorno, {nome}!"
```

Questo invece è rimasto indietro: nel programma ora c'è lo sconto con la tessera. **Aggiorna** lo riscrive com'è adesso.

<!-- momark: source fonti/conto.py#L4-L7 -->
```python
def conto(ordine):
    """Il totale di un ordine, in euro."""
    totale = sum(LISTINO[cosa] for cosa in ordine)
    return round(totale, 2)
```

## Un file che non c'è più

<!-- momark: source fonti/fornitori.md "Il latte arriva il martedì." -->
Il latte fresco arriva ogni martedì mattina.

## Prova tu

<!-- momark: source fonti/listino.md#L8 "Aperto dalle 7:00 alle 19:30." -->
Il bar è aperto dalle 7:00 alle 19:30, tutti i giorni tranne il lunedì.

1. Il paragrafo qui sopra è in regola. Clicca la sua linea grigia e poi **Apri la fonte**: il listino si apre in un'altra scheda.
2. Cambia l'orario di chiusura e salva con Ctrl+S.
3. Torna qui: dopo un paio di secondi compare il triangolo.

Per collegare un testo tuo, cliccalo con il tasto destro e scegli **Collega alla fonte…**. Per inserire un pezzo di un file, apri la barra dei comandi con Ctrl+Spazio e cerca **Codice da un file**.
