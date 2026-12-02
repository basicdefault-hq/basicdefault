# basicDEFAULT

The site for [basicdefault.com](https://basicdefault.com): a home for creative work and other things.

Plain HTML and CSS. No build step, no dependencies.

## Preview

```bash
python3 -m http.server 4173
```

Then open http://localhost:4173.

## Editing

- **Work:** each kind of work is a tile in the hero and a row below it in `index.html`. When one goes live, change both statuses and link the row's name.
- **Colours:** shared tokens start in `tokens.css`; the bold look at the end of `styles.css` sets the final values.
- **Logo:** the BDHQ files and usage rules are in `brand/`.
- **Type:** Archivo (wide, black, capitals) for headings and Inter for text, both from Google Fonts.
