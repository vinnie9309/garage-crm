import {
  Checkbox,
  type CSSVariablesResolver,
  createTheme,
  defaultVariantColorsResolver,
  Input,
  InputWrapper,
  type MantineColorsTuple,
  Modal,
  Table,
  type VariantColorsResolver,
} from '@mantine/core';

/** Graphite: near-black and greys; colour is kept for statuses. Lightest to darkest. */
const graphite: MantineColorsTuple = ['#F4F5F6', '#E6E8EB', '#CDD1D6', '#B1B6BD', '#8E949C', '#6E747C', '#50555D', '#3A3E45', '#2B2F36', '#1C1F24'];
/** Light-mode greys, slightly warm: page, hover, borders and muted text. */
const gray: MantineColorsTuple = ['#F7F7F6', '#EFEFEE', '#E9E9E7', '#E4E4E2', '#D4D5D4', '#A9ABAE', '#808389', '#63666B', '#3F4246', '#1A1B1D'];
/** Dark mode: text (0–2), borders (4), controls (5–6), cards (7), page (9). */
const dark: MantineColorsTuple = ['#E8E9EB', '#C9CCD1', '#9A9DA3', '#6B6F76', '#33363B', '#2A2C30', '#222428', '#18191B', '#141516', '#111213'];

/**
 * Filled controls in the primary colour are near-black in light mode and near-white in dark
 * mode. Mantine picks their text colour from the light shade only, which gives white on
 * near-white in dark mode, so their text uses a variable that flips with the scheme.
 */
const variantColorResolver: VariantColorsResolver = (input) => {
  const colors = defaultVariantColorsResolver(input);
  const primary = !input.color || input.color === input.theme.primaryColor;
  return input.variant === 'filled' && primary ? { ...colors, color: 'var(--carm-on-primary)' } : colors;
};

// Subtle corners everywhere: 2–5px. Badges and pills use 'xl', so they stay at 5px too.
export const theme = createTheme({
  primaryColor: 'graphite',
  // Near-black buttons in light mode; near-white ones (with dark text) in dark mode.
  primaryShade: { light: 8, dark: 1 },
  autoContrast: true,
  variantColorResolver,
  cursorType: 'pointer', // checkboxes, switches and other controls get the hand cursor too, like links
  colors: { graphite, gray, dark },
  white: '#FFFFFF',
  black: '#1A1B1D',
  defaultRadius: 'sm',
  radius: { xs: '2px', sm: '3px', md: '4px', lg: '5px', xl: '5px' },
  fontFamily: 'Onest, system-ui, sans-serif',
  headings: { fontFamily: 'Onest, system-ui, sans-serif' },
  components: {
    Modal: Modal.extend({ defaultProps: { centered: true } }), // in the middle of the screen, not near the top
    // Table cells stay on one line, and a table too wide for the screen scrolls sideways.
    // Free text (a job, a part, a complaint) goes in a TextCell, which wraps between words.
    Table: Table.extend({ styles: { th: { whiteSpace: 'nowrap' }, td: { whiteSpace: 'nowrap' } } }),
    // A field's error sits in the gap under it, so showing one never moves the rest of the form.
    Input: Input.extend({ styles: { wrapper: { marginBottom: 0 } } }),
    Checkbox: Checkbox.extend({ styles: { labelWrapper: { position: 'relative' } } }),
    InputWrapper: InputWrapper.extend({
      styles: {
        root: { position: 'relative' },
        error: { position: 'absolute', top: '100%', left: 0, right: 0, marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
      },
    }),
  },
});

/**
 * Colours of our own: the page behind the cards, the revenue chart's two series, and links.
 * A link rests a shade off the text colour and turns darker on hover (lighter in dark mode,
 * where darker would sink into the background); see clickable.css.
 */
export const cssVariablesResolver: CSSVariablesResolver = () => ({
  variables: {},
  light: {
    '--carm-page': '#F5F5F4',
    '--carm-chart-net': graphite[7],
    '--carm-chart-vat': graphite[3],
    '--mantine-color-anchor': graphite[6],
    '--carm-on-primary': '#FFFFFF',
    '--carm-anchor-hover': graphite[9],
  },
  dark: {
    '--carm-page': dark[9],
    '--carm-chart-net': graphite[2],
    '--carm-chart-vat': graphite[6],
    '--mantine-color-anchor': graphite[3],
    '--carm-on-primary': graphite[9],
    '--carm-anchor-hover': graphite[1],
  },
});

/** Invoices and offers always print light, even when the screen is dark. */
export function printInLight() {
  const root = document.documentElement;
  let screen: string | null = null;
  window.addEventListener('beforeprint', () => {
    screen = root.getAttribute('data-mantine-color-scheme');
    root.setAttribute('data-mantine-color-scheme', 'light');
  });
  window.addEventListener('afterprint', () => {
    if (screen) root.setAttribute('data-mantine-color-scheme', screen);
  });
}
