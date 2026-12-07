import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { registerDecisionContext } from '@aviation/ai-explainer/browser'
import { Routes, Route, useLocation } from 'react-router-dom'
import { Container, AppBar, Toolbar, Typography, Box, Button } from '@mui/material'
import { BugReport } from '@mui/icons-material'
import { motion, AnimatePresence, type Variants } from 'framer-motion'
import { ThemeProvider, createTheme } from '@mui/material/styles'
import useMediaQuery from '@mui/material/useMediaQuery'
import Navigation from './components/Navigation'
import KeyboardShortcuts from './components/KeyboardShortcuts'
import { ErrorBoundary } from './components/ErrorBoundary'
import { LoadingState } from './components/shared'
import { getRuntimeEnv, githubNewIssueUrl } from './utils'
import { reportFrontendError } from './utils/issueReporting'

// Code splitting with React.lazy for better performance
const RouteAssessmentPage = lazy(() => import('./pages/RouteAssessmentPage'))
const FlightPlannerPage = lazy(() => import('./pages/FlightPlannerPage'))
const NotamsPage = lazy(() => import('./pages/NotamsPage'))
const WeatherPage = lazy(() => import('./pages/WeatherPage'))
const AirportsPage = lazy(() => import('./pages/AirportsPage'))
const WeightBalancePage = lazy(() => import('./pages/WeightBalancePage'))
const AircraftLibraryPage = lazy(() => import('./pages/AircraftLibraryPage'))
const FilingPage = lazy(() => import('./pages/FilingPage'))
const AircraftPerformancePage = lazy(() => import('./pages/AircraftPerformancePage'))
const ChartsPage = lazy(() => import('./pages/ChartsPage'))
const OfflinePage = lazy(() => import('./pages/OfflinePage'))
const CockpitPage = lazy(() => import('./pages/CockpitPage'))

function MissingRoute() {
  const location = useLocation()

  useEffect(() => {
    void reportFrontendError(new Error(`Missing route: ${location.pathname}`), {
      kind: 'missing-route',
      extra: {
        pathname: location.pathname,
        search: location.search,
      },
    })
  }, [location.pathname, location.search])

  return (
    <Box>
      <Typography variant="h5" sx={{ mb: 1 }}>
        Page not found
      </Typography>
      <Typography variant="body1" color="text.secondary">
        {location.pathname}
      </Typography>
    </Box>
  )
}

// Animation variants for page transitions
const pageVariants: Variants = {
  initial: {
    opacity: 0,
    y: 20,
  },
  animate: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.3,
      ease: 'easeOut',
    },
  },
  exit: {
    opacity: 0,
    y: -20,
    transition: {
      duration: 0.2,
      ease: 'easeIn',
    },
  },
}

function App() {
  useEffect(() => registerDecisionContext(() => ({
    application: 'Flight Planner',
    decision: 'Displayed planning, weather and airport results',
    page: window.location.pathname,
    displayedFacts: document.querySelector('[data-aviation-private="true"]') || ['/aircraft-library', '/aircraft-performance', '/weight-balance', '/cockpit', '/filing'].some((path) => window.location.pathname.startsWith(path)) ? 'Private aircraft documents, performance data and receiver telemetry are excluded from general explanations.' : (document.querySelector('main')?.textContent ?? '').slice(0, 3500),
  }), 'Explain the displayed aviation information and its limitations using the supplied facts.'), [])
  const [themeMode, setThemeMode] = useState<'light' | 'dark' | 'night' | 'high-contrast'>('light');

  const theme = useMemo(() => {
    const baseMode: 'light' | 'dark' =
      themeMode === 'night' || themeMode === 'high-contrast' ? 'dark' : themeMode
    return createTheme({
      palette: {
        mode: baseMode,
        ...(themeMode === 'night' && {
          background: {
            default: '#1e1e1e',
            paper: '#333333',
          },
          text: {
            primary: '#e0e0e0',
            secondary: '#ffcccb',
          },
        }),
        ...(themeMode === 'high-contrast' && {
          contrastThreshold: 3,
          tonalOffset: 0.2,
          background: {
            default: '#000000',
            paper: '#ffffff',
          },
          text: {
            primary: '#000000',
            secondary: '#ff0000',
          },
        }),
      },
    })
  }, [themeMode]);
  const location = useLocation()
  // const theme = useTheme()
  const isSmall = useMediaQuery(theme.breakpoints.down('sm'))

  const [repoUrl, setRepoUrl] = useState<string | null>(null)
  const [revision, setRevision] = useState<string | null>(null)
  const runtimeRepoUrl = getRuntimeEnv('VITE_REPO_URL')
  const runtimeSha = getRuntimeEnv('VITE_GIT_SHA')

  useEffect(() => {
    if (runtimeRepoUrl) {
      setRepoUrl(runtimeRepoUrl)
      return
    }

    if (!navigator.onLine) return

    void fetch('/api/meta')
      .then(async (r) => {
        if (!r.ok) return null
        const json = (await r.json()) as { repo_url?: string | null; revision?: string | null }
        return { repo_url: json.repo_url || null, revision: json.revision || null }
      })
      .then((v) => {
        if (!v) return
        if (v.repo_url) setRepoUrl(v.repo_url)
        if (v.revision) setRevision(v.revision)
      })
      .catch(() => undefined)
  }, [runtimeRepoUrl])

  const reportIssueHref = useMemo(() => {
    if (!repoUrl) return null

    const now = new Date()
    const body = [
      '## Bug report',
      '',
      'Describe what happened:',
      '',
      '## Context',
      `- URL: ${window.location.href}`,
      `- Time (UTC): ${now.toISOString()}`,
      `- Revision: ${runtimeSha || revision || 'unknown'}`,
      `- User agent: ${navigator.userAgent}`,
    ].join('\n')

    return githubNewIssueUrl(repoUrl, {
      title: 'Bug: ',
      body,
    })
  }, [repoUrl, revision, runtimeSha])

  return (
    <ThemeProvider theme={theme}>
    <ErrorBoundary>
      <Box sx={{ flexGrow: 1, minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        <AppBar position="static" component="header" role="banner">
          <Toolbar>
            <Typography variant="h6" component="h1" sx={{ flexGrow: 1 }}>
              ✈️ VFR Flight Planner
            </Typography>

            {reportIssueHref ? (
              <Button
                color="inherit"
                size="small"
                startIcon={<BugReport />}
                component="a"
                href={reportIssueHref}
                target="_blank"
                rel="noreferrer"
              >
                Report issue
              </Button>
            ) : null}
          </Toolbar>
        </AppBar>

        <Navigation />
        <Box sx={{ display: 'flex', justifyContent: 'center', mb: 2 }}>
          <Button variant="contained" onClick={() => setThemeMode('light')}>Day Mode</Button>
          <Button variant="contained" onClick={() => setThemeMode('night')} sx={{ mx: 1 }}>Night Mode</Button>
          <Button variant="contained" onClick={() => setThemeMode('high-contrast')}>High Contrast Mode</Button>
        </Box>
        <KeyboardShortcuts />

        <Container
          maxWidth="xl"
          sx={{ mt: isSmall ? 2 : 4, mb: isSmall ? 2 : 4, flex: 1 }}
          component="main"
          role="main"
        >
          <Suspense fallback={<LoadingState message="Loading page..." />}>
            <AnimatePresence mode="wait">
              <motion.div
                key={location.pathname}
                variants={pageVariants}
                initial="initial"
                animate="animate"
                exit="exit"
              >
                <Routes location={location}>
                  <Route path="/" element={<FlightPlannerPage />} />
                  <Route path="/route-assessment" element={<RouteAssessmentPage />} />
                  <Route path="/weather" element={<WeatherPage />} />
                  <Route path="/notams" element={<NotamsPage />} />
                  <Route path="/filing" element={<Box data-aviation-private="true"><FilingPage /></Box>} />
                  <Route path="/airports" element={<AirportsPage />} />
                  <Route path="/weight-balance" element={<Box data-aviation-private="true"><WeightBalancePage /></Box>} />
                  <Route path="/aircraft-library" element={<Box data-aviation-private="true"><AircraftLibraryPage /></Box>} />
                  <Route path="/aircraft-performance" element={<Box data-aviation-private="true"><AircraftPerformancePage /></Box>} />
                  <Route path="/charts" element={<ChartsPage />} />
                  <Route path="/offline" element={<OfflinePage />} />
                  <Route path="/cockpit" element={<Box data-aviation-private="true"><CockpitPage /></Box>} />
                  <Route path="*" element={<MissingRoute />} />
                </Routes>
              </motion.div>
            </AnimatePresence>
          </Suspense>
        </Container>
      </Box>
    </ErrorBoundary>
    </ThemeProvider>
  )
}

export default App
