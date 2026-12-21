# 루시 인증 메일 템플릿 (한국어)

Supabase는 **별도 메일 발송 서비스(SMTP)를 연결해야** 메일 내용을 바꿀 수 있어요.
SMTP를 연결한 뒤 Supabase 대시보드 → Authentication → Emails → Templates에서 아래처럼 붙여 넣으면 돼요.

| Supabase 템플릿 | 제목(Subject) | 내용(Body) 파일 |
|---|---|---|
| Confirm sign up | [루시] 가입을 확인해 주세요 | confirm-signup.html |
| Reset password | [루시] 비밀번호를 새로 정해 주세요 | reset-password.html |
| Change email address | [루시] 새 이메일 주소를 확인해 주세요 | change-email.html |
