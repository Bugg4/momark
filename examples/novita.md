---
momark:
  toc-depth: 2
  heading-numbering: 1.2.3
  heading-numbering-from: 2
  heading-case-1: upper
---

# Le novità di MoMark

Questo documento serve a provare tutto quello che si è aggiunto: le formule, i diagrammi, i titoli in maiuscolo e le appendici. Fai clic su una formula o su un diagramma: sopra si apre il testo da cui nasce, e si vede subito che cosa cambia mentre scrivi. Esc, o un clic fuori, lo chiude. Con il tasto destro, **Mostra** lo apre in grande: si sposta con il mouse e si ingrandisce con Ctrl e la rotella.

[toc]

## Le formule

### Nella riga

L'energia $E$ di un corpo fermo dipende dalla sua massa $m$: basta scrivere $E = mc^2$ tra due dollari, o premere **Ctrl+M**. Un'area è $A = \pi r^2$, un angolo è $\alpha \leq 90^\circ$, metà è $\frac{1}{2}$. I prezzi restano prezzi: il pane costa 3$ e il vino 12$.

### Su una riga loro

Con due dollari e Invio, o con **Ctrl+Maiusc+M**:

$$
x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a} \tag{1}
$$

Somme, integrali e limiti:

$$
\sum_{n=1}^{\infty} \frac{1}{n^2} = \frac{\pi^2}{6}
\qquad
\int_{-\infty}^{+\infty} e^{-x^2}\,dx = \sqrt{\pi}
\qquad
\lim_{x \to 0} \frac{\sin x}{x} = 1
$$

Tabelle di numeri e casi:

$$
A = \begin{pmatrix} 1 & 2 \\ 3 & 4 \end{pmatrix}
\qquad
|x| = \begin{cases} x & \text{se } x \geq 0 \\ -x & \text{se } x < 0 \end{cases}
$$

Passaggi uno sotto l'altro, con l'uguale in fila:

$$
\begin{aligned}
(a + b)^2 &= (a + b)(a + b) \\
          &= a^2 + 2ab + b^2
\end{aligned}
$$

Si può scrivere anche così, come su GitHub:

```math
\vec{F} = m\,\vec{a} \qquad \overline{AB} \perp \overline{CD} \qquad \color{teal}{\sqrt[3]{27} = 3}
```

## I diagrammi

Si inseriscono con **Ctrl+Spazio**, scrivendo «diagramma».

### Riquadri e frecce

```mermaid
flowchart TD
    A([Ho fame]) --> B{C'è la pasta?}
    B -->|Sì| C[Metto su l'acqua]
    B -->|No| D[/Vado a fare la spesa/]
    D -.-> B
    C ==> E((A tavola!))
    style E fill:#ffe0b2,stroke:#e65100
```

### Grafico a torta

```mermaid
pie showData title Le spese del mese
    "Casa" : 550
    "Cibo" : 320
    "Trasporti" : 90
    "Svago" : 75
```

### Mappa mentale

```mermaid
mindmap
    root((Vacanza))
        Mare
            Ombrellone
            Crema solare
        Montagna
            Scarponi
            Borraccia
        Documenti
            Biglietti
```

### Linea del tempo

```mermaid
timeline
    title Un po' di storia
    1492 : Scoperta dell'America
    1861 : Unità d'Italia
    1946 : Voto alle donne : Nasce la Repubblica
    1969 : L'uomo sulla Luna
```

### Calendario dei lavori

```mermaid
gantt
    title I lavori in casa
    dateFormat YYYY-MM-DD
    axisFormat %d/%m
    section Fuori
        Tetto :done, a, 2026-03-02, 10d
        Facciata :active, b, after a, 8d
    section Dentro
        Pittura :c, after a, 6d
        Festa :milestone, after b, 0d
```

### Grafico a barre

```mermaid
xychart-beta
    title "Visite al museo"
    x-axis [gennaio, febbraio, marzo, aprile]
    y-axis "Persone" 0 --> 100
    bar [40, 65, 90, 72]
    line [40, 65, 90, 72]
```

### Chi dice cosa a chi

```mermaid
sequenceDiagram
    actor Anna
    participant Luca
    Anna->>Luca: Ci vediamo stasera?
    alt è libero
        Luca-->>Anna: Volentieri!
    else ha da fare
        Luca-->>Anna: Facciamo domani
    end
    Note over Anna,Luca: Si va al cinema
```

### Altri

Ci sono tutti quelli di Mermaid. Una famiglia:

```mermaid
classDiagram
    direction LR
    class Animale {
        +String nome
        +verso()
    }
    Animale <|-- Gatto
    Animale <|-- Cane
    Cane "1" *-- "4" Zampa
```

Gli stati di una porta:

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Chiusa
    Chiusa --> Aperta : spingo
    Aperta --> Chiusa : tiro
    Chiusa --> [*]
```

Come si scelgono le cose da fare:

```mermaid
quadrantChart
    x-axis Facile --> Difficile
    y-axis Poco utile --> Molto utile
    quadrant-1 Con calma
    quadrant-2 Subito
    quadrant-3 Forse
    quadrant-4 Lascia stare
    Telefonare: [0.2, 0.8]
    Il giardino: [0.75, 0.7]
    La cantina: [0.8, 0.2]
```

### Uno sbagliato

Qui manca una parentesi: resta il testo, e sotto si legge che cosa non va.

```mermaid
flowchart TD
    A[Inizio --> B[Fine]
```

## I titoli

Il titolo in cima è scritto «Le novità di MoMark», ma si vede in maiuscolo: è solo l'aspetto, e si sceglie per ogni livello nelle impostazioni (**Ctrl+,**).

<!-- momark: no number -->
## Un titolo senza numero

I titoli hanno un numero da soli. Dal menu di un titolo, con il tasto destro, si può togliere, come qui.

<!-- momark: appendix -->
## La prima appendice

Da qui i numeri ricominciano, con le lettere. Anche questo è nel menu del titolo: «Le appendici iniziano qui».

### Un paragrafo dell'appendice

Il suo numero è A.1.

## La seconda appendice

Questa è la B. Per tornare alle formule: [Le formule](#le-formule).
