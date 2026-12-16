import { lazy, Suspense } from 'react'
import Layout from './components/Layout'
import { ErrorBoundary } from './components/ErrorBoundary'
import { seemsSignedIn } from './account/store'

const WaitlistPage = lazy(() => import('./waitlist/WaitlistPage'))
const ViewerPage = lazy(() => import('./viewer/ViewerPage'))
const HomePage = lazy(() => import('./home/HomePage'))
const PricingPage = lazy(() => import('./pricing/PricingPage'))
const ExplorePage = lazy(() => import('./explore/ExplorePage'))
const LandingPage = lazy(() => import('./landing/LandingPage'))
const AdminPage = lazy(() => import('./admin/AdminPage'))
const LabRun = lazy(() => import('./lab/LabRun'))
const NotFound = lazy(() => import('./site/NotFound'))

function App() {
  const path = location.pathname.replace(/\/$/, '')
  const share = path.match(/^\/s\/([A-Za-z0-9]{10})$/)
  // One of the sample projects on Explore, opened like a shared scene.
  const sample = path.match(/^\/explore\/([a-z-]+)$/)
  // The front door: signed-in people land on their scenes, everyone else on
  // the landing page. Links with anything extra, such as a room to join,
  // open the editor, as they did before it moved to /edit.
  const front = path === '' && !location.search
  const home = front && seemsSignedIn()
  const landing = front && !home
  // The editor lives at /edit. The bare front page with something extra, such
  // as ?room=, still opens it for links made before the move.
  const editor = path === '/edit' || (path === '' && Boolean(location.search))
  return (
    <ErrorBoundary>
      {share ? (
        <Suspense fallback={null}>
          <ViewerPage slug={share[1]} />
        </Suspense>
      ) : sample ? (
        <Suspense fallback={null}>
          <ViewerPage sample={sample[1]} />
        </Suspense>
      ) : home ? (
        <Suspense fallback={null}>
          <HomePage />
        </Suspense>
      ) : landing ? (
        <Suspense fallback={null}>
          <LandingPage />
        </Suspense>
      ) : path === '/lab/run' ? (
        <Suspense fallback={null}>
          <LabRun />
        </Suspense>
      ) : path === '/admin' ? (
        <Suspense fallback={null}>
          <AdminPage />
        </Suspense>
      ) : path === '/explore' ? (
        <Suspense fallback={null}>
          <ExplorePage />
        </Suspense>
      ) : path === '/pricing' ? (
        <Suspense fallback={null}>
          <PricingPage />
        </Suspense>
      ) : path === '/waitlist' ? (
        <Suspense fallback={null}>
          <WaitlistPage />
        </Suspense>
      ) : editor ? (
        <Layout />
      ) : (
        <Suspense fallback={null}>
          <NotFound />
        </Suspense>
      )}
    </ErrorBoundary>
  )
}

export default App
