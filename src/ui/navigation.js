/* ──────────────────────────────────────────────────────
 *  Navigation — View switching & bottom nav management
 * ────────────────────────────────────────────────────── */

/**
 * Switch active view and update nav state.
 * @param {string} viewId - ID of the view to activate
 */
export function setView(viewId) {
  document.querySelectorAll('.view').forEach((view) => {
    view.classList.toggle('active', view.id === viewId);
  });

  document.querySelectorAll('[data-view]').forEach((button) => {
    button.classList.toggle('active', button.dataset.view === viewId);
  });

  // Only show add button on queue view
  const addButton = document.getElementById('addButton');
  if (addButton) {
    addButton.style.display = viewId === 'queueView' ? '' : 'none';
  }
}

/**
 * Bind click handlers on all nav items.
 */
export function initNavigation() {
  document.querySelectorAll('[data-view]').forEach((button) => {
    button.addEventListener('click', () => setView(button.dataset.view));
  });
}
