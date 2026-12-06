/**
 * Legacy `/you` route retired into the unified `Notes → Your year` room.
 * Redirects seamlessly so any existing link or bookmark still lands on it.
 */

import { Navigate } from 'react-router-dom'

export function WhatItKnowsPage() {
  return <Navigate to="/memories?tab=year" replace />
}
