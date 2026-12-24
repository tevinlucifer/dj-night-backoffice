<script setup>
import { computed, ref } from 'vue'
import {
  inMemoryPersistence,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth'
import {
  deleteDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  updateDoc,
} from 'firebase/firestore'
import { firebaseAuth, firestore, isFirebaseConfigured } from './firebase'

const TICKET_PRICE_LKR = 3000

const email = ref('')
const password = ref('')
const staffEmail = ref('')
const bookings = ref([])
const search = ref('')
const statusFilter = ref('all')
const loginError = ref('')
const dashboardError = ref('')
const isAuthenticated = ref(false)
const isLoggingIn = ref(false)
const isLoadingBookings = ref(false)
const updatingIds = ref([])

const isConfigured = isFirebaseConfigured

const filteredBookings = computed(() => {
  const queryText = search.value.trim().toLowerCase()

  return bookings.value.filter((booking) => {
    const matchesStatus = statusFilter.value === 'all' || booking.status === statusFilter.value
    const matchesQuery = !queryText || [
      booking.customer_name,
      booking.email,
      booking.phone,
    ].some((value) => String(value || '').toLowerCase().includes(queryText))

    return matchesStatus && matchesQuery
  })
})

const pendingCount = computed(() => bookings.value.filter((booking) => booking.status === 'pending').length)
const paidCount = computed(() => bookings.value.filter((booking) => booking.status === 'paid').length)
const ticketCount = computed(() => bookings.value.reduce((sum, booking) => sum + Number(booking.quantity || 0), 0))

function getOrderTotal(booking) {
  const qty = Number(booking.quantity ?? 0)
  const unitPrice = Number(booking.ticket_price ?? booking.unit_price_lkr ?? TICKET_PRICE_LKR)
  const rawTotal = booking.total_lkr ?? booking.total_amount ?? booking.total
  const parsed = Number(rawTotal)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : qty * unitPrice
}

function formatCurrency(value) {
  const amount = Number(value)
  return `LKR ${(Number.isFinite(amount) ? Math.max(0, amount) : 0).toLocaleString('en-LK')}`
}

function formatDate(value) {
  if (!value) return 'Just now'
  const date =
    typeof value?.toDate === 'function'
      ? value.toDate()
      : value?.seconds
        ? new Date(value.seconds * 1000)
        : new Date(value)

  if (Number.isNaN(date.getTime())) return 'Just now'

  return date.toLocaleString('en-LK', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

async function login() {
  loginError.value = ''

  if (!isConfigured || !firebaseAuth || !firestore) {
    loginError.value = 'Add your Firebase web app settings to this app’s .env file, then restart the dev server.'
    return
  }

  isLoggingIn.value = true

  try {
    await setPersistence(firebaseAuth, inMemoryPersistence)
    const { user } = await signInWithEmailAndPassword(firebaseAuth, email.value.trim(), password.value)
    const staffRecord = await getDoc(doc(firestore, 'ticket_staff', user.uid))

    if (!staffRecord.exists()) {
      await signOut(firebaseAuth)
      loginError.value = 'This account has not been added to the ticket staff list.'
      return
    }

    staffEmail.value = user.email || email.value.trim()
    password.value = ''
    isAuthenticated.value = true
    await loadBookings()
  } catch (error) {
    console.error('Backoffice login failed', error)
    loginError.value = 'Sign-in failed. Check your staff credentials, Firebase configuration and Firestore rules.'
  } finally {
    isLoggingIn.value = false
  }
}

async function loadBookings() {
  if (!firestore || !isAuthenticated.value) return

  isLoadingBookings.value = true
  dashboardError.value = ''

  try {
    const bookingsQuery = query(collection(firestore, 'ticket_bookings'), orderBy('created_at', 'desc'))
    const snapshot = await getDocs(bookingsQuery)
    bookings.value = snapshot.docs.map((booking) => ({
      id: booking.id,
      ...booking.data(),
    }))
  } catch (error) {
    console.error('Could not load ticket orders', error)
    dashboardError.value = 'Ticket orders could not be loaded. Check your connection and Firestore rules, then try again.'
  } finally {
    isLoadingBookings.value = false
  }
}

async function updateStatus(booking, status) {
  dashboardError.value = ''
  updatingIds.value = [...updatingIds.value, booking.id]

  try {
    await updateDoc(doc(firestore, 'ticket_bookings', booking.id), { status })
    const current = bookings.value.find((item) => item.id === booking.id)
    if (current) current.status = status

    if (status === 'paid') {
      const response = await fetch('/api/confirm-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: booking.id,
          email: booking.email,
          customer_name: booking.customer_name,
          quantity: booking.quantity,
          total_lkr: getOrderTotal(booking),
        }),
      })

      if (!response.ok) {
        dashboardError.value = `Status updated to Paid, but the confirmation email to ${booking.email} failed to send.`
      }
    }
  } catch (error) {
    console.error('Could not update ticket order', error)
    dashboardError.value = 'The ticket status was not changed. Check Firestore rules and try again.'
  } finally {
    updatingIds.value = updatingIds.value.filter((id) => id !== booking.id)
  }
}

async function adjustTicketQuantity(booking, delta) {
  const currentQty = Number(booking.quantity ?? 1)
  const nextQty = currentQty + delta
  if (nextQty < 1 || nextQty > 20) return

  const unitPrice = Number(booking.ticket_price ?? booking.unit_price_lkr ?? TICKET_PRICE_LKR)
  const currentTotal = getOrderTotal(booking)
  const nextTotal = nextQty * unitPrice
  const actionLabel = delta > 0 ? 'increase' : 'reduce'

  const confirmed = window.confirm(
    `Confirm ${actionLabel} tickets for ${booking.customer_name || 'this guest'}?\n` +
      `Tickets: ${currentQty} → ${nextQty}\n` +
      `Order total: ${formatCurrency(currentTotal)} → ${formatCurrency(nextTotal)}`,
  )
  if (!confirmed) return

  dashboardError.value = ''
  updatingIds.value = [...updatingIds.value, booking.id]

  try {
    await updateDoc(doc(firestore, 'ticket_bookings', booking.id), {
      quantity: nextQty,
      ticket_price: unitPrice,
      total_lkr: nextTotal,
      total_amount: nextTotal,
    })

    const current = bookings.value.find((item) => item.id === booking.id)
    if (current) {
      current.quantity = nextQty
      current.ticket_price = unitPrice
      current.total_lkr = nextTotal
      current.total_amount = nextTotal
    }
  } catch (error) {
    console.error('Could not update ticket quantity', error)
    dashboardError.value = 'The ticket quantity was not changed. Check Firestore rules and try again.'
  } finally {
    updatingIds.value = updatingIds.value.filter((id) => id !== booking.id)
  }
}
async function deleteBooking(booking) {
  const confirmed = window.confirm(
    `Delete booking for ${booking.customer_name || 'this guest'}?\n` +
      `Reference: #${booking.id.slice(0, 8).toUpperCase()}\n` +
      `Tickets: ${booking.quantity} · ${formatCurrency(getOrderTotal(booking))}\n\n` +
      `This cannot be undone.`,
  )
  if (!confirmed) return

  dashboardError.value = ''
  updatingIds.value = [...updatingIds.value, booking.id]

  try {
    await deleteDoc(doc(firestore, 'ticket_bookings', booking.id))
    bookings.value = bookings.value.filter((item) => item.id !== booking.id)
  } catch (error) {
    console.error('Could not delete ticket order', error)
    dashboardError.value = 'The ticket booking could not be deleted. Check Firestore rules and try again.'
  } finally {
    updatingIds.value = updatingIds.value.filter((id) => id !== booking.id)
  }
}

async function logout() {
  if (firebaseAuth) await signOut(firebaseAuth)
  staffEmail.value = ''
  bookings.value = []
  isAuthenticated.value = false
}
</script>

<template>
  <main class="app-frame">
    <header class="topbar">
      <a class="brand" href="#" aria-label="DJ Night backoffice home">
        <span class="brand-icon" aria-hidden="true">DJ</span>
        <span><strong>DJ NIGHT</strong><small>ROYAL MOUNT HOTEL · BACKOFFICE</small></span>
      </a>
      <span class="secure-label"><span></span> STAFF PORTAL</span>
    </header>

    <section v-if="!isAuthenticated" class="login-layout">
      <div class="login-copy">
        <span class="eyebrow"><span></span> TICKET MANAGEMENT</span>
        <h1>Good evenings<br />start <em>behind the scenes.</em></h1>
        <p>Sign in to review ticket orders, confirm payments and keep the celebration running smoothly.</p>
        <div class="login-event"><span aria-hidden="true">✦</span> 31st Night Gala Dinner <i></i> 31 December</div>
      </div>

      <form class="login-card" @submit.prevent="login">
        <span class="card-eyebrow">WELCOME BACK</span>
        <h2>Staff sign in</h2>
        <p class="card-copy">Use the staff account created for your Firebase project.</p>

        <div v-if="!isConfigured" class="notice notice-info" role="status">
          Firebase is not configured. Copy <code>.env.example</code> to <code>.env</code>, add your Firebase web app settings, then restart this app.
        </div>

        <label for="staff-email">Email address</label>
        <input id="staff-email" v-model="email" type="email" autocomplete="username" placeholder="staff@royalmount.lk" required />
        <label for="staff-password">Password</label>
        <input id="staff-password" v-model="password" type="password" autocomplete="current-password" placeholder="Enter your password" required />

        <p v-if="loginError" class="notice notice-error" role="alert">{{ loginError }}</p>

        <button class="primary-button" type="submit" :disabled="isLoggingIn">
          {{ isLoggingIn ? 'Signing in…' : 'Sign in to backoffice' }} <span aria-hidden="true">→</span>
        </button>
        <p class="login-footnote">Access is limited to staff accounts added to the ticket staff list.</p>
      </form>
    </section>

    <section v-else class="dashboard">
      <div class="dashboard-heading">
        <div>
          <span class="eyebrow"><span></span> 31ST NIGHT GALA DINNER</span>
          <h1>Ticket orders</h1>
          <p>Review bookings and manually confirm payments.</p>
        </div>
        <div class="account-actions">
          <span class="signed-in">Signed in as <strong>{{ staffEmail }}</strong></span>
          <button class="quiet-button" type="button" @click="loadBookings" :disabled="isLoadingBookings">
            {{ isLoadingBookings ? 'Refreshing…' : '↻ Refresh' }}
          </button>
          <button class="text-button" type="button" @click="logout">Sign out</button>
        </div>
      </div>

      <p v-if="dashboardError" class="notice notice-error dashboard-notice" role="alert">{{ dashboardError }}</p>

      <div class="stats-grid">
        <article class="stat-card">
          <span class="stat-icon">◷</span>
          <div><span class="stat-label">Awaiting payment</span><strong>{{ pendingCount }}</strong><small>ticket orders</small></div>
        </article>
        <article class="stat-card">
          <span class="stat-icon">✓</span>
          <div><span class="stat-label">Payment confirmed</span><strong>{{ paidCount }}</strong><small>ticket orders</small></div>
        </article>
        <article class="stat-card">
          <span class="stat-icon">♧</span>
          <div><span class="stat-label">Tickets requested</span><strong>{{ ticketCount }}</strong><small>across all orders</small></div>
        </article>
      </div>

      <section class="orders-panel" aria-labelledby="orders-heading">
        <div class="orders-toolbar">
          <div>
            <h2 id="orders-heading">All orders <span>{{ filteredBookings.length }}</span></h2>
            <p>New orders appear as soon as guests submit the ticket form.</p>
          </div>
          <div class="filters">
            <label class="sr-only" for="order-search">Search orders</label>
            <input id="order-search" v-model="search" type="search" placeholder="Search name, email or phone" />
            <label class="sr-only" for="status-filter">Filter by payment status</label>
            <select id="status-filter" v-model="statusFilter">
              <option value="all">All statuses</option>
              <option value="pending">Awaiting payment</option>
              <option value="paid">Payment confirmed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
        </div>

        <div v-if="isLoadingBookings && !bookings.length" class="empty-state">Loading ticket orders…</div>
        <div v-else-if="!filteredBookings.length" class="empty-state">
          <span aria-hidden="true">✦</span>
          <strong>{{ bookings.length ? 'No matching orders' : 'No ticket orders yet' }}</strong>
          <p>{{ bookings.length ? 'Try another search or status filter.' : 'Orders from the ticket website will show up here.' }}</p>
        </div>
        <div v-else class="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Guest</th>
                <th scope="col">Contact</th>
                <th scope="col">Tickets</th>
                <th scope="col">Order total</th>
                <th scope="col">Date received</th>
                <th scope="col">Payment status</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="booking in filteredBookings" :key="booking.id">
                <td data-label="Guest">
                  <strong class="guest-name">{{ booking.customer_name }}</strong>
                  <small class="order-id">#{{ booking.id.slice(0, 8).toUpperCase() }}</small>
                </td>
                <td data-label="Contact">
                  <a :href="`mailto:${booking.email}`">{{ booking.email }}</a>
                  <a :href="`tel:${booking.phone}`">{{ booking.phone }}</a>
                </td>
                <td data-label="Tickets">
                  <div class="qty-controls" aria-label="Adjust ticket count">
                    <button
                      type="button"
                      class="qty-button"
                      :disabled="updatingIds.includes(booking.id) || Number(booking.quantity) <= 1"
                      :aria-label="`Reduce tickets for ${booking.customer_name}`"
                      @click="adjustTicketQuantity(booking, -1)"
                    >−</button>
                    <span class="qty-value">{{ booking.quantity }}</span>
                    <button
                      type="button"
                      class="qty-button"
                      :disabled="updatingIds.includes(booking.id) || Number(booking.quantity) >= 20"
                      :aria-label="`Increase tickets for ${booking.customer_name}`"
                      @click="adjustTicketQuantity(booking, 1)"
                    >+</button>
                  </div>
                </td>
                <td data-label="Order total"><strong>{{ formatCurrency(getOrderTotal(booking)) }}</strong></td>
                <td data-label="Date received">{{ formatDate(booking.created_at) }}</td>
                <td data-label="Payment status">
                  <select
                    class="status-select"
                    :class="`status-${booking.status}`"
                    :value="booking.status"
                    :disabled="updatingIds.includes(booking.id)"
                    :aria-label="`Payment status for ${booking.customer_name}`"
                    @change="updateStatus(booking, $event.target.value)"
                  >
                    <option value="pending">Awaiting payment</option>
                    <option value="paid">Payment confirmed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
      <p class="dashboard-footnote">Payments are recorded manually by the hotel. This dashboard does not collect card details.</p>
    </section>
  </main>
</template>