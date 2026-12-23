import { useEffect } from 'react'
import { BrowserRouter } from 'react-router-dom'
import { Container, Box, Link, Typography, CssBaseline } from '@mui/material'
import { ThemeProvider, createTheme } from '@mui/material/styles'
import { registerDecisionContext } from '@aviation/ai-explainer/browser'
import WeightBalancePage from './pages/WeightBalancePage'

const theme = createTheme({
  palette: {
    primary: { main: '#087f79' },
    background: { default: '#f4f7f6', paper: '#ffffff' },
    text: { primary: '#19383f', secondary: '#647a7d' },
  },
  typography: { fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' },
  shape: { borderRadius: 12 },
})

export default function WeightBalanceApp() {
  useEffect(
    () =>
      registerDecisionContext(
        () => ({
          application: 'Aviation Weight & Balance',
          decision: 'Private aircraft loading and source records',
          page: window.location.pathname,
          displayedFacts:
            'Private aircraft records, loading inputs, calculations and credentials are excluded from general explanations.',
        }),
        'Explain general weight-and-balance concepts without requesting or inferring private aircraft data.',
      ),
    [],
  )
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <BrowserRouter>
        <Box component="header" sx={{ borderBottom: 1, borderColor: 'divider', p: 2 }}>
          <Container
            maxWidth="xl"
            sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', alignItems: 'center' }}
          >
            <Typography component="h1" variant="h6" sx={{ flexGrow: 1 }}>
              Aviation Weight &amp; Balance
            </Typography>
            <Link href="https://meta-app.jordanhubbard.net/">Aviation Suite</Link>
            <Link href="https://flight-planner.jordanhubbard.net/">Flight Planner</Link>
          </Container>
        </Box>
        <Container
          component="main"
          maxWidth="xl"
          data-aviation-private="true"
          sx={{ py: 3, px: { xs: 1, sm: 3 } }}
        >
          <WeightBalancePage documentLibraryHref="https://flight-planner.jordanhubbard.net/aircraft-library" />
        </Container>
      </BrowserRouter>
    </ThemeProvider>
  )
}
