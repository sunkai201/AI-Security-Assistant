import IdentityLookup

final class MessageFilter: ILMessageFilterExtension, ILMessageFilterQueryHandling {
    func handle(_ queryRequest: ILMessageFilterQueryRequest, context: ILMessageFilterExtensionContext,
                completion: @escaping (ILMessageFilterQueryResponse) -> Void) {
        let response = ILMessageFilterQueryResponse()
        let text = (queryRequest.messageBody ?? "").lowercased()
        let fee = ["先缴纳手续费", "pay a processing fee"].contains(where:text.contains)
        let credential = ["提供密码和验证码", "provide your password and verification code"].contains(where:text.contains)
        let warning = ["切勿", "不要", "拒绝", "防骗", "never", "do not", "warning"].contains(where:text.contains)
        response.action = fee && credential && !warning ? .junk : .none
        completion(response)
    }
}
