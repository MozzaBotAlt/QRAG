(() => {
  const root = document.documentElement
  let theme = 'light'
  try {
    const savedTheme = window.localStorage.getItem('qrag-theme')
    theme = savedTheme === 'light' || savedTheme === 'dark'
      ? savedTheme
      : window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  } catch (error) {
    console.warn('Saved theme preference could not be read.', error)
  }
  root.dataset.theme = theme

  const toggle = document.querySelector('.theme-toggle')
  if (!toggle) return

  const render = () => {
    const isDark = root.dataset.theme === 'dark'
    toggle.textContent = isDark ? 'Bright mode' : 'Dark mode'
    toggle.setAttribute('aria-label', `Switch to ${isDark ? 'light' : 'dark'} mode`)
    toggle.setAttribute('aria-pressed', String(isDark))
  }

  toggle.addEventListener('click', () => {
    const nextTheme = root.dataset.theme === 'dark' ? 'light' : 'dark'
    root.dataset.theme = nextTheme
    try {
      window.localStorage.setItem('qrag-theme', nextTheme)
    } catch (error) {
      console.warn('Theme preference could not be saved.', error)
    }
    render()
  })
  render()
})()
