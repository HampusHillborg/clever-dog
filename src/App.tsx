import { lazy, Suspense } from 'react'
import { Routes, Route, BrowserRouter, Navigate, useLocation } from 'react-router-dom'
import './i18n'  // Import i18n configuration
import CookieConsent from './components/CookieConsent'
import ProtectedCustomerRoute from './components/customer/ProtectedCustomerRoute'
// Lazy load components
const StaffanstorpPage = lazy(() => import('./pages/StaffanstorpPage'))
const AdminPage = lazy(() => import('./components/AdminPage'))
const LoginPage = lazy(() => import('./pages/LoginPage'))
const AcceptInvitePage = lazy(() => import('./pages/AcceptInvitePage'))
const CustomerDashboardPage = lazy(() => import('./pages/CustomerDashboardPage'))
const CustomerDogPage = lazy(() => import('./pages/CustomerDogPage'))
const PrivacyPolicyPage = lazy(() => import('./pages/PrivacyPolicyPage'))
const AccountDeletionPage = lazy(() => import('./pages/AccountDeletionPage'))
import { BookingProvider } from './components/BookingContext'
import './App.css'
import { servicePages } from './seo/pages'
const ServicePage = lazy(() => import('./pages/ServicePage'))

const Loading = () => <div className="h-screen flex items-center justify-center">Loading...</div>

// Also handle cached HTML and client-side navigation to old homepage URLs.
function HomepageAlias() {
  const { search, hash } = useLocation()
  return <Navigate to={`/${search}${hash}`} replace />
}

function App() {
  return (
    <BookingProvider>
      <div className="min-h-screen bg-light">
        <BrowserRouter>
          <CookieConsent>
            <Routes>
              <Route path="/index" element={<HomepageAlias />} />
              <Route path="/index.html" element={<HomepageAlias />} />
              {servicePages.map(page => <Route key={page.path} path={page.path} element={<Suspense fallback={<Loading />}><ServicePage page={page} /></Suspense>} />)}
              <Route path="/" element={
                <Suspense fallback={<Loading />}><StaffanstorpPage /></Suspense>
              } />
              <Route path="/staffanstorp" element={
                <Suspense fallback={<Loading />}><StaffanstorpPage /></Suspense>
              } />
              <Route path="/admin" element={
                <Suspense fallback={<Loading />}><AdminPage /></Suspense>
              } />
              <Route path="/login" element={
                <Suspense fallback={<Loading />}><LoginPage /></Suspense>
              } />
              <Route path="/login/accept-invite" element={
                <Suspense fallback={<Loading />}><AcceptInvitePage /></Suspense>
              } />
              <Route path="/kund" element={
                <Suspense fallback={<Loading />}>
                  <ProtectedCustomerRoute><CustomerDashboardPage /></ProtectedCustomerRoute>
                </Suspense>
              } />
              <Route path="/kund/hund/:id" element={
                <Suspense fallback={<Loading />}>
                  <ProtectedCustomerRoute><CustomerDogPage /></ProtectedCustomerRoute>
                </Suspense>
              } />
              <Route path="/privacy" element={
                <Suspense fallback={<Loading />}><PrivacyPolicyPage /></Suspense>
              } />
              <Route path="/integritetspolicy" element={
                <Suspense fallback={<Loading />}><PrivacyPolicyPage /></Suspense>
              } />
              <Route path="/radera-konto" element={
                <Suspense fallback={<Loading />}><AccountDeletionPage /></Suspense>
              } />
              <Route path="/delete-account" element={
                <Suspense fallback={<Loading />}><AccountDeletionPage /></Suspense>
              } />
            </Routes>
          </CookieConsent>
        </BrowserRouter>
      </div>
    </BookingProvider>
  )
}

export default App
