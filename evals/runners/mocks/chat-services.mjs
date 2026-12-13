function unexpected() {
  throw new Error("Configure this chat boundary for the current case.")
}

export const chatServices = {}
export function resetChatServices(overrides = {}) {
  Object.assign(chatServices, {
    authenticate: unexpected,
    admission: unexpected,
    ownedChat: unexpected,
    directChat: unexpected,
    replyBot: unexpected,
    findAttempt: unexpected,
    ownedTurns: unexpected,
    saveTurn: unexpected,
    retryTurn: unexpected,
    ensureRun: unexpected,
    refreshStatus: unexpected,
    respond: unexpected,
    cancelRun: unexpected,
    attach: unexpected,
    finish: unexpected,
    end: unexpected,
    loadMessages: unexpected,
    billingPeriod: unexpected,
    getWritable: unexpected,
    sleep: unexpected,
    stream: unexpected,
    ...overrides,
  })
}
resetChatServices()

export const auth = () => chatServices.authenticate()
export const getChatReplyAdmission = (...args) =>
  chatServices.admission(...args)
export const getOwnedChat = (...args) => chatServices.ownedChat(...args)
export const getDirectChat = (...args) => chatServices.directChat(...args)
export const getChatReplyBot = (...args) => chatServices.replyBot(...args)
export const findReplyAttempt = (...args) => chatServices.findAttempt(...args)
export const ownedChatTurnsQuery = (...args) => chatServices.ownedTurns(...args)
export const saveUserTurn = (...args) => chatServices.saveTurn(...args)
export const retryUserTurn = (...args) => chatServices.retryTurn(...args)
export const ensureReplyRun = (...args) => chatServices.ensureRun(...args)
export const refreshReplyStatus = (...args) =>
  chatServices.refreshStatus(...args)
export const replyStream = (...args) => chatServices.respond(...args)
export const cancelReplyRun = (...args) => chatServices.cancelRun(...args)
export const attachReplyRun = (...args) => chatServices.attach(...args)
export const completeReply = (...args) => chatServices.finish(...args)
export const endPendingReply = (...args) => chatServices.end(...args)
export const loadReplyContext = (...args) => chatServices.loadMessages(...args)
export const getUsagePeriod = (...args) => chatServices.billingPeriod(...args)
export const getWritable = () => chatServices.getWritable()
export const sleep = (...args) => chatServices.sleep(...args)
export const getWorkflowMetadata = () => ({ workflowRunId: "synthetic-run" })
export class FatalError extends Error {}
export class RetryableError extends Error {}

export class MeteredGoogleModel {
  constructor(modelId, period) {
    this.modelId = modelId
    this.period = period
  }
}

export class WorkflowAgent {
  constructor(options) {
    this.options = options
  }

  stream(options) {
    return chatServices.stream(this.options, options)
  }
}
