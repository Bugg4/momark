LISTINO = {"caffè": 1.30, "cappuccino": 1.80, "tè": 1.50}


def conto(ordine, tessera=False):
    """Il totale di un ordine, in euro."""
    totale = sum(LISTINO[cosa] for cosa in ordine)
    if tessera:
        totale = totale * 0.9
    return round(totale, 2)


def saluta(nome):
    return f"Buongiorno, {nome}!"
