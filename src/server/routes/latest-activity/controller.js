import { formatDate } from '#/config/nunjucks/filters/format-date.js'
import { getPublisherActivity } from '#/server/services/publisher-activity.js'

/**
 * Shows when trade-gateway-publisher last polled TRACES and last published to each queue or topic.
 */
export const latestActivityController = {
  async handler(_request, h) {
    const activity = await getPublisherActivity()

    return h.view('latest-activity/index', {
      pageTitle: 'Latest activity',
      unavailable: activity === null,
      pollingRows: activity?.polling.map(toPollingRow),
      publishingRows: activity?.publishing.map(toPublishingRow)
    })
  }
}

function toPollingRow(item) {
  return [
    { text: item.dataType },
    { text: formatTime(item.lastPolledAt) },
    { text: formatTime(item.lastRetrievedAt) },
    { text: formatTime(item.lastFailedAt) }
  ]
}

function toPublishingRow(item) {
  return [
    { text: item.name },
    { text: item.queueOrTopicName },
    { text: item.transport?.toUpperCase() },
    { text: formatTime(item.lastPublishedAt) },
    { text: formatTime(item.lastFailedAt) }
  ]
}

function formatTime(value) {
  return value ? formatDate(value, 'd MMM yyyy, HH:mm:ss') : 'None recorded'
}
