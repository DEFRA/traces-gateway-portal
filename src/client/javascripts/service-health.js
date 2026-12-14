// Service health page: fills in the services that were still being checked when the page was sent.
//
// The server sends the page straight away. Rows still being checked have data-status="checking". For each one,
// this asks /service-health/services/{index} for the result and swaps in the row HTML the server renders, so the
// fastest services appear first. Once every row is in, it shows the problem banner and when the services were
// checked. Without JavaScript, the page offers a link to /service-health?wait=true instead.

const checkingSelector = 'tr[data-status="checking"]'

export function summariseProblems(count) {
  if (count === 0) {
    return null
  }

  return count === 1
    ? '1 service has problems'
    : `${count} services have problems`
}

async function fetchResult(row) {
  const response = await fetch(
    `/service-health/services/${encodeURIComponent(row.dataset.serviceIndex)}`,
    { headers: { accept: 'application/json' } }
  )

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`)
  }

  return response.json()
}

function showCouldNotCheck(row) {
  row.dataset.status = 'unknown'
  row.dataset.problem = 'true'

  const tag = row.querySelector('.govuk-tag')
  tag.className = 'govuk-tag govuk-tag--red'
  tag.textContent = 'Unknown'
  row.lastElementChild.textContent =
    'Could not get the result. Refresh the page to try again.'
}

function updateSummary(root, checkedAt) {
  const problems = root.querySelectorAll('tr[data-problem="true"]').length
  const summary = summariseProblems(problems)
  const banner = root.querySelector('[data-service-health-banner]')
  const status = root.querySelector('[data-service-health-status]')
  const checkedAtText = root.querySelector('[data-service-health-checked-at]')

  if (summary) {
    root.querySelector('[data-service-health-summary]').textContent = summary
    banner.hidden = false
  }

  if (checkedAt) {
    checkedAtText.textContent = `Last checked at ${checkedAt.text}.`
  }

  status.textContent = `All services checked. ${summary ?? 'No problems found.'}`
}

export async function initServiceHealth(root = document) {
  const container = root.querySelector('[data-module="app-service-health"]')
  const rows = container
    ? [...container.querySelectorAll(checkingSelector)]
    : []

  if (rows.length === 0) {
    return
  }

  let earliest = null

  await Promise.all(
    rows.map(async (row) => {
      try {
        const result = await fetchResult(row)
        row.outerHTML = result.rowHtml

        if (!earliest || result.checkedAt < earliest.iso) {
          earliest = { iso: result.checkedAt, text: result.checkedAtText }
        }
      } catch {
        showCouldNotCheck(row)
      }
    })
  )

  updateSummary(container, earliest)
}
