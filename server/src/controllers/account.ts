import { handle } from "../middleware/auth";
import { sendData } from "../utils/response";
import * as S from "../schemas/account";
import { id } from "../schemas/common";
import * as account from "../services/account";
import { signIn } from "./index";

export const forgotPassword = handle((req, res) => {
  // Not awaited: the response and its timing are the same whether or not the account exists
  void account.requestPasswordReset(S.forgot.parse(req.body).email).catch(e => console.error("Password reset request failed", e));
  sendData(res, { message: "If that email has an account, a reset link is on its way." });
});
export const resetPassword = handle(async (req, res) => {
  const d = S.reset.parse(req.body);
  await account.resetPassword(d.token, d.password);
  sendData(res, { reset: true });
});
export const getAccount = handle((_req, res) => sendData(res, account.account(res.locals.user)));
export const updateAccount = handle(async (req, res) => sendData(res, await account.updateAccount(res.locals.user, S.profileChanges.parse(req.body))));
export const changePassword = handle(async (req, res) => {
  const d = S.passwordChange.parse(req.body);
  signIn(res, await account.changePassword(res.locals.user, d.currentPassword, d.newPassword, req.get("user-agent")));
});
export const listSessions = handle(async (_req, res) => sendData(res, await account.listSessions(res.locals.user, res.locals.sessionId)));
export const revokeSession = handle(async (req, res) => sendData(res, await account.revokeSession(res.locals.user, S.sessionId.parse(req.params).id)));
export const revokeOthers = handle(async (_req, res) => sendData(res, await account.revokeOtherSessions(res.locals.user, res.locals.sessionId)));
export const listUsers = handle(async (_req, res) => sendData(res, await account.listUsers(res.locals.user)));
export const updateUser = handle(async (req, res) => sendData(res, await account.updateUser(res.locals.user, id.parse(req.params).id, S.userChanges.parse(req.body))));
export const revokeUserSessions = handle(async (req, res) => sendData(res, await account.revokeUserSessions(res.locals.user, id.parse(req.params).id)));
