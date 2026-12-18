# JiKang Productivity

Monorepo JKP cho Sprint 01. Web dùng Next.js App Router, React, Tailwind CSS và React Hook Form. API dùng NestJS, Prisma và PostgreSQL. Hai ứng dụng chia sẻ schema Zod trong `packages/contracts`.

## Chạy local

Yêu cầu Node.js 22.12 trở lên, pnpm 11.25.0 và Docker Compose. Từ thư mục JKP, cài package và tạo cấu hình API.

```bash
npm install -g pnpm@11.25.0
pnpm install --frozen-lockfile
cp apps/api/.env.example apps/api/.env
docker compose up -d --wait
pnpm db:generate
pnpm db:migrate
```

Trên PowerShell, dùng `Copy-Item apps/api/.env.example apps/api/.env` thay cho lệnh sao chép ở trên.

Chạy `pnpm dev`, rồi chọn **Đăng ký** trên trang Đăng nhập để tạo tài khoản có đầy đủ quyền. Để tạo tài khoản với bộ quyền chỉ định qua CLI, chọn `read` để chỉ xem Tài khoản, `write` để xem và sửa tên hiển thị hoặc `none` để chỉ vào Tổng quan. Mật khẩu tạo tài khoản phải có ít nhất 12 ký tự.

```bash
read -rsp 'Mật khẩu JKP: ' JKP_NEW_ACCOUNT_PASSWORD
export JKP_NEW_ACCOUNT_PASSWORD
pnpm account:create cuong@example.com "Cường" write
unset JKP_NEW_ACCOUNT_PASSWORD
pnpm dev
```

PowerShell có thể đọc mật khẩu ẩn trên máy hỗ trợ `Read-Host -MaskInput`.

```powershell
$env:JKP_NEW_ACCOUNT_PASSWORD = Read-Host -Prompt "Mật khẩu JKP" -MaskInput
pnpm account:create cuong@example.com "Cường" write
Remove-Item Env:JKP_NEW_ACCOUNT_PASSWORD
pnpm dev
```

Mở [JKP](http://localhost:23000). Swagger local ở [API docs](http://127.0.0.1:24000/docs). Dùng URL web đã đặt trong `WEB_ORIGIN` để gửi các thao tác từ trình duyệt.

## Không gian làm việc

Sau khi đăng nhập, header và điều hướng nằm trong khung cố định theo chiều cao màn hình. Điều hướng gom theo **Công việc**, **Thời gian**, **Học tập**, **Tài chính**, **Cá nhân** và **Quản trị**, tùy quyền của tài khoản. Trên màn hình nhỏ dùng nút **Mở điều hướng** hoặc **Tìm trang**.

Các màn hình có nhiều phần dùng tab. Tab hỗ trợ mũi tên trái/phải, Home và End. Bảng và danh sách dài cuộn trong vùng dữ liệu riêng. Với biểu mẫu hoặc màn hình quá thấp, nội dung đọc và nhập vẫn có thể cuộn trong khung làm việc.

## US-13

- `POST /auth/login` nhận email và mật khẩu, tạo phiên và trả thông tin tài khoản cùng quyền.
- `GET /auth/me` kiểm tra phiên và trả tài khoản cùng quyền hiện tại.
- `POST /auth/logout` thu hồi phiên và trả `204`.
- `GET /account` và `PATCH /account` là màn hình và API tự phục vụ để kiểm tra quyền đọc và ghi. Quyền ghi yêu cầu cả quyền đọc. API chỉ dùng ID của tài khoản trong phiên.
- Trình duyệt gọi các API qua đường dẫn cùng origin tại `/api`. Phiên dùng cookie HttpOnly, còn PostgreSQL lưu hash của mã phiên. Phiên lỗi trả `401`, thiếu quyền trả `403` và dữ liệu nhập sai trả `400`.

## US-24

Mở **Đăng nhập → Đăng ký**, nhập email và mật khẩu từ 12 đến 256 ký tự. Sau khi có thông báo thành công, đăng nhập bằng tài khoản vừa tạo. Tên hiển thị ban đầu lấy phần trước `@` của email đã chuẩn hóa, tối đa 80 ký tự. Có thể đổi tên trong **Tài khoản**.

- `POST /api/auth/register` nhận `email`, `password`, `confirmPassword`. Trả `201` với `account {id, email}`, `400` khi dữ liệu sai hoặc có trường ngoài hợp đồng, và `409` khi email chuẩn hóa đã tồn tại.
- Khi tạo, backend lưu toàn bộ mã trong danh mục `Permission` vào `User.permissions`, gồm các quyền quản trị đã khai báo. Sau khi đăng nhập, `GET /api/auth/session` trả quyền hiệu lực theo cùng hợp đồng với `GET /api/auth/me`. API nghiệp vụ áp dụng phạm vi dữ liệu của tài khoản trong phiên.

## US-01

Để cấp quyền dự án quý khi tạo tài khoản, thêm đối số thứ tư `read` hoặc `write` sau quyền tài khoản. Ví dụ `pnpm account:create cuong@example.com "Cường" write write`. Với tài khoản đã có, thêm `quarter-project:read` vào `User.permissions` để xem và thêm `quarter-project:write` để tạo hoặc sửa.

Chạy `pnpm db:migrate` và `pnpm --filter @jkp/contracts build`. Lưu các mốc lịch đã đối chiếu vào file JSON rồi chạy `pnpm --filter @jkp/api plan-period:import cuong@example.com "<đường dẫn tuyệt đối đến calendar.json>"`. Ví dụ về dữ liệu Quý 1 trong FRS.

```json
[
  { "periodType": "QUARTER", "label": "Quý 1", "startDate": "2026-11-09", "endDate": "2027-02-08" }
]
```

Lệnh nhập cập nhật kỳ có cùng loại và ngày bắt đầu trong tài khoản, giữ nguyên ID. Lệnh từ chối các khoảng chồng ngày của cùng loại kỳ. Đăng nhập và mở **Dự án quý** để tạo JKQP001, xác nhận khoảng ngày và thêm sản phẩm. API đọc lịch qua `GET /api/plan-periods?type=QUARTER`. API dự án và sản phẩm nằm dưới `/api/quarter-projects`.

## US-02

Chạy `pnpm db:generate` và `pnpm db:migrate`. Khi tạo tài khoản, đối số thứ năm `read` hoặc `write` cấp quyền Action Plan. Ví dụ, `pnpm account:create cuong@example.com "Cường" write write write` cấp quyền ghi cho cả ba chức năng. Với tài khoản đã có, thêm `action-plan:read` vào `User.permissions` để xem và thêm `action-plan:write` để chỉnh danh mục hoặc trạng thái.

Nạp JSON lịch qua `plan-period:import` như US-01. `periodType` nhận `DAY`, `WEEK`, `MONTH`, `QUARTER`, `YEAR` hoặc `TRIENNIALLY`. Mốc đầu và cuối tính theo ngày lịch, bao gồm cả hai ngày. Tuần chạy từ thứ Hai đến Chủ nhật. Tháng đầu có thể bắt đầu giữa tháng, ví dụ 09–30/11/2026. Cần đối chiếu workbook JKDL để nạp lịch và lịch sử thực tế. Ghi riêng mã `Q` và các dòng `#REF!` để xác minh trước khi ánh xạ dữ liệu cũ.

Trong **Action Plan**, tạo lĩnh vực, mục tiêu tùy chọn và Action **Đọc sách**. Nhập lần lượt `15–30 phút`, `1/4 cuốn`, `1 cuốn`, `3 cuốn`, `12 cuốn` và `36 cuốn`. Trong **Plan Tracking**, chọn các kỳ đã nạp và kiểm tra chỉ tiêu. Ghi **Một phần** ở tuần, **Hoàn thành** ở quý rồi đưa ô tuần về **Trống**. Mở lại quý để kiểm tra trạng thái đã lưu. Kiểm tra dòng **Báo cáo tổng hợp** ở tháng, quý, năm và 3 năm.

API dùng `/api/action-plan`, `/api/plan-periods` và `/api/plan-tracking`. OpenAPI có tại `/docs` trên API local. `ActionManagementModule` xuất `PlanTrackingService.getQuarterlyActions(accountId, actionIds, quarterPeriodId)` để US-14 lấy dữ liệu Action theo quý.

## US-03

Chạy `pnpm db:generate` và `pnpm db:migrate`. Đối số thứ sáu của `account:create` cấp quyền Task Assignment. Ví dụ `pnpm account:create cuong@example.com "Cường" write none none write`. Với tài khoản đã có, thêm `task-assignment:read` vào `User.permissions` để xem và thêm `task-assignment:write` để ghi.

Mở **Task Assignment** để thêm, sửa, chuyển nhóm hoặc hoàn thành task cá nhân. Mỗi nhóm tải 14 task mỗi trang và có thể tải thêm. Tổng task và Quá hạn tính trên toàn bộ task đang mở. Hạn là ngày lịch tùy chọn. Task mở có hạn trước ngày hiện tại theo múi giờ `Asia/Ho_Chi_Minh` được tính quá hạn.

API nằm dưới `/api/task-assignments`. Dùng `GET /summary` để đọc bộ đếm, `PATCH /:id` với `{ "dueDate": null }` để xóa hạn và `PUT /:id/completion` để hoàn thành task.

## US-04

Chạy `pnpm db:generate` và `pnpm db:migrate`. Đối số thứ bảy của `account:create` cấp quyền Blocking. Ví dụ `pnpm account:create cuong@example.com "Cường" write none none none write`. Với tài khoản hiện có, cấp `blocking:read` để xem và thêm `blocking:write` để lưu.

Mở **Thiết lập Blocking** để xem bảy nhóm cột từ Thứ Hai đến Chủ nhật. Mỗi nhóm chỉ có tiêu đề tên thứ. Ba ô của mỗi khung giờ lần lượt là giờ bắt đầu, giờ kết thúc và khối. Ô khối hiển thị tên khi xem và nhận mã khi sửa.

Bấm đúp ô đã có dữ liệu, bấm **Chỉnh sửa** hoặc nhấn `Ctrl+E` để sửa. Bấm đúp ô của một thứ trống để mở chế độ sửa và thêm ba ô nhập. Trong khi sửa, nhấn `↓` ở khung cuối để thêm khung trong cùng thứ. Nhấn `→` từ ô Khối hoặc `←` từ ô giờ bắt đầu để thêm khung khi thứ liền kề trống. Mũi tên chuyển giữa các ô và `Enter` trong ô đang sửa sẽ lưu lịch. Biểu tượng ghi chú mở ghi chú của khung giờ. Nhập giờ theo dạng `HH:mm`, chia khối qua nửa đêm tại `24:00` và `00:00`. Xóa hết khung của một thứ rồi lưu để bỏ cấu hình thứ đó.

Trong **Danh mục khối**, bấm **Tạo khối** hoặc bấm đúp vùng trống để tạo một dòng nhập. Bấm đúp khối có sẵn để sửa tại chỗ hoặc bấm chuột phải và chọn **Edit** hoặc **Delete**. Muốn xóa một khối đang được dùng, gỡ nó khỏi lịch và lưu lịch trước. Đổi mã hoặc tên khối giữ các khung giờ theo ID. Mã và tên khối mỗi loại là duy nhất trong tài khoản. Hộp **Chọn khối** của một dòng lịch cũng hỗ trợ tạo khối. Migration chuyển mỗi nhãn cũ thành một khối theo tài khoản với mã `LEGACY-*` và giữ giờ, ghi chú, revision.

**Tải mẫu Excel** xuất lịch đã lưu thành bảy nhóm cột như bảng web, mỗi thứ có ba ô theo thứ tự giờ bắt đầu, giờ kết thúc và mã khối. Ghi chú lịch nằm trong ghi chú Excel của ô mã khối. Trong sheet **Danh mục khối**, thêm dòng để tạo khối hoặc giữ mã và sửa tên, mô tả để cập nhật. Ô mô tả trống xóa mô tả cũ. Mã mới chỉ xuất hiện trong sheet **Blocking** sẽ tự tạo khối với mã làm tên. Cụm mã như `ENG + HSK + KOR` dùng mã `ENG_HSK_KOR` và giữ tên gốc nếu JKP tự tạo khối.

Giữ sheet **Hướng dẫn** để kiểm tra revision. Sửa giờ kết thúc, mã khối hoặc ghi chú để cập nhật khung cùng thứ và giờ bắt đầu. Đổi giờ bắt đầu sẽ chuyển khung sang mốc mới. Xóa nội dung ba ô để bỏ khung khỏi lịch. Dùng **Nhập Excel** để xem bản nháp, rồi bấm **Lưu** để ghi danh mục trước và đồng bộ cả tuần trong cùng một transaction. Việc bỏ một dòng khỏi sheet **Danh mục khối** giữ khối tương ứng trong hệ thống. Tệp `.xlsx` tối đa 5 MB và có revision còn hiệu lực. Mẫu cũ dạng danh sách vẫn có thể nhập.

`GET /api/blocking/schedule` trả đủ bảy thứ theo ISO. `PUT /api/blocking/schedule` lưu các thứ thay đổi trong cùng transaction, kiểm tra revision và phạm vi tài khoản. Khoảng chồng giờ trả `422` kèm thứ và vị trí dòng. Revision cũ trả `409`. `GET/POST /api/blocking/blocks` đọc và tạo khối. `PUT /api/blocking/blocks/:id` sửa mã, tên và mô tả. `DELETE /api/blocking/blocks/:id` trả `204` khi xóa thành công hoặc `409` khi khối đang được dùng. Dashboard và `/api/blocking/week` đọc tên hiện tại từ danh mục.

`PUT /api/blocking/schedule/import` yêu cầu `blocking:write`, nhận danh mục và lịch bảy thứ theo mã khối, trả `{ schedule, blocks }`. Khi nhập vào mã mới khớp nhãn cũ dùng mã hệ thống `LEGACY-*`, JKP giữ ID của khối cũ nếu mã cũ không được dùng trong tệp.

Trên header, bấm **Tìm trang** hoặc nhấn `Ctrl+F`. Tìm theo tên trang có dấu hoặc không dấu, dùng mũi tên để chọn và nhấn `Enter` để mở. Kết quả dựa trên quyền của phiên hiện tại.

## US-05

Trong **Tổng quan**, mục **Block hiện tại** hiển thị tên, giờ và ghi chú của khối đang diễn ra theo múi giờ hiệu lực của tài khoản. Khối có hiệu lực từ giờ bắt đầu đến trước giờ kết thúc. Ngoài các khung đã cấu hình, mục này hiện **Không có block**. Dashboard tải lại sau mỗi 30 giây khi tab hiển thị và khi quay lại tab. Mở **Thiết lập Blocking** để xem mẫu tuần.

`GET /api/dashboard/blocking/current` yêu cầu quyền `blocking:read` và trả `{ slot }`. Giá trị `slot` là `null` khi không có khối giờ hiện hành. API theo ngày `GET /api/dashboard/blocking` vẫn trả `{ date, weekday, timeZone, slots }` và nhận `?date=YYYY-MM-DD`.

## US-06

Chạy `pnpm db:generate` và `pnpm db:migrate`. Đối số thứ chín của `account:create` cấp quyền Pomodoro. Ví dụ `pnpm account:create cuong@example.com "Cường" write none none none none none write`. Với tài khoản hiện có, cấp `pomodoro:read` để xem và thêm `pomodoro:write` để điều khiển phiên.

Mở **Pomodoro**, chọn nhóm tùy ý rồi bắt đầu tập trung. Tải lại trang hoặc mở tab thứ hai để xem cùng phiên. Bấm **Tạm dừng**, **Tiếp tục** hoặc **Dừng sớm**. Sau phiên tập trung thứ tư hoàn tất, trang gợi ý nghỉ dài. Mỗi pha bắt đầu khi người dùng bấm nút.

API timer và lịch sử nằm dưới `/api/pomodoro`. Tùy chọn hiệu lực đọc và lưu qua `GET /api/me/preferences` và `PATCH /api/me/preferences`. Ví dụ gửi `{"focusMinutes":30}` để phiên tập trung bắt đầu sau đó dùng 30 phút. Thời lượng mặc định là 25/5/15 phút và ngày lịch sử dùng múi giờ hiệu lực, mặc định `Asia/Ho_Chi_Minh`. Ca TC01–TC07 nằm trong `apps/api/test/pomodoro.e2e-spec.ts`.

## US-07

Chạy `pnpm db:generate` và `pnpm db:migrate`. Đối số thứ tám của `account:create` cấp quyền Action Log. Ví dụ `pnpm account:create cuong@example.com "Cường" write none read none none write`. Với tài khoản hiện có, cấp `action-plan:read` và `action-log:read` để xem, thêm `action-log:write` để tạo, sửa và xóa.

Trong **Action Plan**, chọn **Ghi Action Log** hoặc **Xem log** cạnh Action. Trang **Action Log** lọc theo Action, nhóm và khoảng ngày. Từ chi tiết, **Mở theo dõi ngày** mở kỳ ngày tương ứng nếu kỳ đó đã được nạp. Trạng thái kỳ được lưu tại **Plan Tracking**. Ngày mặc định và ngày tối đa khi nhập log lấy theo múi giờ hiệu lực của tài khoản.

Swagger mô tả CRUD tại `/api/action-logs`. POST mới trả `201`. Gửi lại cùng khóa và cùng nội dung trả `200` với log hiện tại. Cùng khóa với nội dung khác trả `409`. Nếu log đã bị xóa, lần gửi lại trả `404`. Mỗi lần ghi độc lập dùng một `clientRequestId` mới.

## US-16

Đăng nhập và mở **Cài đặt cá nhân**. Tài khoản mới dùng `Asia/Ho_Chi_Minh` và thời lượng Pomodoro 25/5/15 phút. Chọn hoặc nhập mã múi giờ IANA, chỉnh thời lượng rồi bấm **Lưu**. Bấm **Khôi phục mặc định** rồi **Lưu** để đặt lại cả bốn trường.

`GET /api/me/preferences` và `PATCH /api/me/preferences` trả toàn bộ tùy chọn hiệu lực của tài khoản trong phiên. Với PATCH, gửi `null` để đặt lại từng trường. Các trường bị bỏ qua giữ giá trị đã lưu. Ví dụ, `{"focusMinutes":null}` đặt thời lượng tập trung về 25 phút. Swagger local mô tả lỗi kiểm tra dữ liệu theo trường. Bảng `UserPreferences` đã có trong migration `20261204010000_us06_pomodoro`.

Sau khi lưu, kiểm tra **Hôm nay** trên Tổng quan và ngày mặc định khi ghi Action Log. Pomodoro dùng thời lượng mới từ lần bắt đầu tiếp theo. Kiểm tra mặc định và dữ liệu đã lưu bằng hai tài khoản riêng.

## US-14

Chạy `pnpm db:generate` và `pnpm db:migrate` để thêm bảng liên kết. Trong **Dự án quý**, mở tên sản phẩm để chọn và gắn nhiều Action, gỡ từng liên kết hoặc lưu tiến độ. Ô chỉ tiêu và trạng thái lấy từ Action Plan theo kỳ quý hiện tại của dự án. Để xóa tiến độ, xóa nội dung ô rồi bấm **Lưu tiến độ**.

Trang chi tiết đọc sản phẩm qua `GET /api/quarter-projects/:projectId/products/:productId`. Các route `GET /actions`, `POST /actions` và `DELETE /actions/:actionId` dưới đường dẫn sản phẩm yêu cầu `quarter-project:read` và `action-plan:read`. Gắn/gỡ Action yêu cầu thêm `quarter-project:write`. Route `PATCH /progress` cần cả hai quyền dự án quý và nhận `{ "progress": null }` để xóa tiến độ.

## US-17

Chạy `pnpm db:generate` và `pnpm db:migrate`. Đối số thứ mười một của `account:create` cấp quyền Dự án. Ví dụ `pnpm account:create cuong@example.com "Cường" write none none none none none none none write`. Với tài khoản hiện có, cấp `project:read` để xem và thêm `project:write` để tạo hoặc sửa dự án và mốc.

Mở **Dự án**, tạo một dự án, đổi tên rồi tìm theo tên mới. Từ chi tiết dự án, thêm mốc và kiểm tra thứ tự theo hạn, với mốc chưa có hạn ở cuối. Trạng thái được cập nhật thủ công. Để xóa mô tả hoặc ngày qua PATCH, gửi `null` cho trường tương ứng.

Swagger local mô tả `/api/projects` và `/api/projects/:projectId/milestones`. US-18 lấy các mốc có thể chọn từ chi tiết dự án. `ProjectManagementModule` xuất `MilestonesService.get(accountId, projectId, milestoneId)` để kiểm tra mốc theo cặp ID và tài khoản. Ca nghiệm thu TC01–TC06 nằm trong `apps/api/test/project-management.e2e-spec.ts`.

## US-18

Chạy `pnpm db:generate` và `pnpm db:migrate`. Trong chi tiết **Dự án**, mở **Công việc** hoặc **Đầu ra** để tạo, lọc theo trạng thái và mốc, rồi mở từng bản ghi để xem hoặc sửa. Quyền xem và ghi dùng chung với US-17. Danh sách sắp theo hạn tăng dần, mục chưa đặt hạn ở cuối.

Swagger mô tả các route `/api/projects/:projectId/tasks` và `/api/projects/:projectId/deliverables`. Từ chi tiết đầu ra, mục **Minh chứng** mở danh sách tệp và liên kết của Deliverable. Xem các ca kiểm thử API trong `apps/api/test/project-items.e2e-spec.ts` và phần US-19 bên dưới.

## US-19

Chạy `pnpm db:generate` và `pnpm db:migrate`. Từ **Dự án** → **Đầu ra** → chi tiết đầu ra, mở **Minh chứng**. Tài khoản có `project:read` được liệt kê và mở minh chứng từ đầu ra của mình. Thêm `project:write` để gắn URL HTTP(S), tải PDF/PNG/JPEG tối đa 10 MiB, sửa nhãn hoặc URL và gỡ mục sau xác nhận.

Nội dung tệp nằm trong bảng riêng `EvidenceFile` của PostgreSQL và được tải qua API có kiểm tra phiên và quyền trên đầu ra. Khi gỡ mục, API ẩn minh chứng và thử dọn nội dung tệp ngay. Tác vụ dọn chạy lại khi API khởi động và mỗi phút. Gửi lại cùng `clientRequestId` và dữ liệu của một mục còn hiệu lực trả cùng ID với HTTP 200. Nếu mục đã gỡ, gửi lại yêu cầu đó trả 404.

Swagger mô tả hai kiểu request của `POST /api/evidence` và route tải `GET /api/evidence/:id/content`. Ca TC01–TC09 nằm trong `apps/api/test/evidence-storage.e2e-spec.ts`.

## US-08

Chạy `pnpm db:generate` và `pnpm db:migrate`. Đối số thứ mười hai của `account:create` cấp quyền học tập. Ví dụ `pnpm account:create cuong@example.com "Cường" write none none none none none none none none write`. Với tài khoản hiện có, cấp `learning:read` để xem và thêm `learning:write` để tạo hoặc sửa.

Mở **Lộ trình học tập**, tạo **Backend**, thêm một bài vào môn **Prisma** và ba bài vào môn **NestJS**. Đánh dấu một bài mỗi môn là **Hoàn tất**, lưu ghi chú rồi mở lại. Hai môn lần lượt hiện 1/1 (100%) và 1/3 (33%), còn lộ trình hiện 2/4 (50%). Tạo thêm một bài để đối chiếu 2/5 (40%). Môn hoặc lộ trình rỗng hiện **Chưa có bài**, 0/0 và 0%.

Các route `/api/learning/roadmaps`, `/api/learning/subjects` và `/api/learning/lessons` được mô tả trong Swagger local. Bỏ qua `position` khi tạo môn hoặc bài để thêm cuối. Dùng `null` trong PATCH để xóa mô tả hoặc ghi chú. Ca TC01–TC07 nằm trong `apps/api/test/learning-management.e2e-spec.ts`.

## US-09

Chạy `pnpm db:generate` và `pnpm db:migrate`. Đối số thứ mười ba của `account:create` cấp quyền Knowledge Backlog. Ví dụ `pnpm account:create cuong@example.com "Cường" write none none none none none none none none none write`. Với tài khoản hiện có, thêm `knowledge:read` vào `User.permissions` để xem và thêm `knowledge:write` để tạo hoặc sửa.

Mở **Knowledge Backlog** → **Danh mục công nghệ**. Thêm Database / Prisma / DB và Backend / NestJS / BE. Tạo mục **Prisma relations** với 4 Active Days, ghi chú và hai URL HTTP(S). Mở lại bằng cách tìm `DB-001`. Chuyển mục sang Backend / NestJS và tìm lại theo Field mới. Mã vẫn là `DB-001` và Proficiency hiển thị **Basic Exposure**. Xóa Active Days để xem **Days Not Provided** hoặc nhập 0 để xem **Not Started**.

Swagger local mô tả `/api/knowledge/technologies` và `/api/knowledge/items`. Khi PATCH, bỏ qua `references` để giữ nguồn, gửi `[]` để xóa toàn bộ nguồn hoặc gửi danh sách mới để thay thế. Dùng `null` để xóa ngày, Priority, Active Days và các trường văn bản tùy chọn. Quá hạn tính theo múi giờ tài khoản. Ca TC01–TC07 nằm trong `apps/api/test/knowledge-management.e2e-spec.ts`.

## US-10

Chạy `pnpm db:generate` và `pnpm db:migrate`. Đối số thứ mười bốn của `account:create` cấp quyền Tài chính. Ví dụ `pnpm account:create cuong@example.com "Cường" write none none none none none none none none none none write`. Với tài khoản hiện có, cấp `finance:read` để xem nhật ký và thêm `finance:write` để tạo, sửa và xóa.

Mở **Nhật ký thu chi**. Ghi các dòng Thu, Chi, Góp quỹ và Rút quỹ. Khi mua bằng tiền đã rút, ghi giao dịch Chi theo khoản mua. Lọc theo tháng, loại và khoản mục. Sửa ngày để chuyển một giao dịch sang tháng khác, sau đó xác nhận xóa và kiểm tra lại danh sách.

Swagger local mô tả `/api/finance/categories` và `/api/finance/transactions`. `amountVnd` là chuỗi số nguyên dương. Dùng `null` trong PATCH để xóa nội dung hoặc ghi chú. Gửi lại cùng `clientRequestId` và nội dung ban đầu trả 200 với cùng ID. Nếu bản ghi đã xóa, phản hồi gửi lại có `deletedAt`.

`FinanceLedgerService.getTotals` cung cấp số thực tế theo khoảng ngày hoặc lũy kế đến ngày chốt cho US-20. Tổng lấy từ giao dịch còn hiệu lực và áp dụng mốc theo dõi khi có. Các ca TC nằm trong `apps/api/test/finance-transactions.e2e-spec.ts`. Ca TC07 dùng dữ liệu mô phỏng theo tổng nêu trong FRS.

## US-20

Chạy `pnpm db:generate` và `pnpm db:migrate`. Vào **Tổng quan tài chính** bằng tài khoản có `finance:read`. Thêm `finance:write` để lưu thiết lập, ngân sách, mục tiêu quỹ và số dư thực tế.

Trong **Quỹ**, đặt ngày bắt đầu theo dõi và nhập số dư ngay trước ngày đó. Dùng **Ngân sách** để nhập lương kế hoạch, hạn mức chi và mức góp của tháng đang chọn. Ghi Thu, Chi, Góp và Rút ở **Nhật ký thu chi**, rồi xem số lũy kế và ngân sách còn lại tại **Tổng quan tài chính**. Trong **Đối chiếu số dư**, nhập số dư tiền mặt và tài khoản ngoài quỹ cùng ngày đo để so với sổ tại ngày đó.

Swagger mô tả `/api/finance/tracking`, `/api/finance/funds`, `/api/finance/budgets/:month`, `/api/finance/reconciliations/:month` và `/api/finance/overview`. Số tiền VND truyền dạng chuỗi số nguyên. Gửi `targetVnd: null` để xóa mục tiêu, hoặc `actualOutsideVnd: null` để xóa số dư thực tế của tháng. Migration `20261204090000_us20_finance_planning` đặt tiền ngoài quỹ đầu kỳ bằng `0` cho các cấu hình cũ. Test `apps/api/test/finance-planning.e2e-spec.ts` bao phủ TC01–TC08, dùng giao dịch mô phỏng theo số đối chiếu FRS.

## US-11

Chạy `pnpm db:generate` và `pnpm db:migrate`. Đối số thứ mười lăm của `account:create` cấp quyền Nhật ký cá nhân. Ví dụ `pnpm account:create cuong@example.com "Cường" write none none none none none none none none none none none write`. Với tài khoản hiện có, cấp `reflection:read` để xem và thêm `reflection:write` để lưu.

Mở **Nhật ký cá nhân**. Trang mở vào hôm nay theo múi giờ trong **Cài đặt cá nhân**. Nhập điều biết ơn, tự đánh giá hoặc chọn điểm từ 1 đến 5 rồi lưu. Chọn ngày cũ bằng bộ chọn hoặc danh sách theo tháng. Khi lưu từ hai tab, bản nháp xung đột được giữ trên form để đối chiếu với bản đã lưu trước khi ghi lại.

`GET /api/reflections?month=YYYY-MM` chỉ trả danh sách ngày có bản ghi. `GET /api/reflections/:entryDate` trả `{ entryDate, entry }` và `entry` là `null` khi chưa có bản ghi. `PUT` cùng đường dẫn nhận revision `0` để tạo, revision hiện tại để sửa và `null` cho trường bỏ trống. `PUT` trả `201` khi tạo, `200` khi cập nhật hoặc gửi lại cùng nội dung, và `409` khi revision cũ có nội dung khác. Các ca US-11-TC01 đến TC07 được đối chiếu trong `apps/api/test/personal-reflection.e2e-spec.ts`.

## US-21

Chạy `pnpm db:generate` và `pnpm db:migrate`. API quét task quá hạn khi khởi động và mỗi giờ sau đó. Ngày quét tính theo múi giờ trong **Cài đặt cá nhân** của chủ task, mặc định `Asia/Ho_Chi_Minh`.

Đăng nhập bằng tài khoản có `task-assignment:read`. Sau khi tạo task mở có hạn trước hôm nay và chạy lượt quét, mở chuông, bật **Chỉ chưa đọc** rồi chọn thông báo. Số chưa đọc giảm và bảng **Task Assignment** làm nổi bật task nguồn. Khi task đã hoàn thành, thông báo vẫn có thể mở bảng hiện hành. Quyền đọc Task Assignment đủ để đánh dấu thông báo của chính mình đã đọc.

Swagger local mô tả `GET /api/notifications`, `PUT /api/notifications/:id/read` và `GET /api/task-assignments/:id`. Các ca US-21-TC01 đến TC07 nằm trong `apps/api/test/notifications.e2e-spec.ts` và dùng đồng hồ giả lập cho lượt quét.

## US-22

Chạy `pnpm db:generate` và `pnpm db:migrate`. Cấp `analytics:read` trong `User.permissions` hoặc dùng đối số thứ mười sáu `read` của `account:create`. Nhóm Action cần `action-plan:read`. Action Log cần thêm `action-log:read`, còn sản phẩm quý và số Action liên kết cần thêm `quarter-project:read`.

Mở **Tổng quan** → **Báo cáo hiệu suất**. Báo cáo mở kỳ ngày chứa hôm nay theo múi giờ cá nhân nếu kỳ đã được nạp. Chọn tuần có 6 Action với 2 hoàn thành và 1 nghỉ để đối chiếu tỷ lệ 40,0%. Kiểm tra dấu gạch khi mọi Action đều nghỉ hoặc danh mục trống. Chọn quý JKQP001 để kiểm tra mốc ngày và mở từng sản phẩm. Liên kết Plan Tracking mở đúng kỳ. Liên kết Action Log lọc từ ngày đầu đến ngày cuối của kỳ.

`GET /api/reports/period-overview?periodId=<uuid>` đọc theo tài khoản trong phiên. Swagger tại `/docs` mô tả các nhóm `OK`, `UNAVAILABLE`, `ERROR` và `NOT_APPLICABLE`. Kỳ ba năm dùng mã `TRIENNIALLY` của US-02.

Migration `20261204110000_us22_report_feature_policy` tạo bảng chính sách để báo cáo đọc trạng thái `ACTION_LOG`. Khi chưa có bản ghi, báo cáo áp dụng `ENABLED`. Sau khi chạy migration US-23, dùng API quản trị để đổi lần lượt sang `DISABLED` và `LOCKED`, rồi làm mới báo cáo để đối chiếu kết quả.

Các ca API TC01–TC09 nằm trong `apps/api/test/period-report.e2e-spec.ts`. Với phần giao diện của TC09, làm chậm một phản hồi báo cáo rồi chọn kỳ khác. Khi phản hồi cũ đến, báo cáo vẫn hiển thị kỳ đang chọn.

## US-23

Chạy `pnpm db:generate` và `pnpm db:migrate`. Cấp `audit:read:own` để xem lịch sử Cá nhân và `audit:read:system` để xem lịch sử Hệ thống. Có thể cấp từng quyền trong `User.permissions` hoặc dùng đối số thứ mười bảy của `account:create` với giá trị `own`, `system`, `both` hoặc `none`.

Đổi trạng thái một Action trong **Plan Tracking** bằng tài khoản có quyền ghi Action Plan. Đổi cấu hình trong **Quản trị chức năng** để tạo sự kiện `FEATURE_POLICY_CHANGED` ở phạm vi Hệ thống.

## Quản trị chức năng US-12

Chạy `pnpm db:generate` và `pnpm db:migrate`. Migration `20261204130000_us12_action_log_policy` đăng ký `ACTION_LOG` với trạng thái `ENABLED`, revision 0 và giữ cấu hình đã tồn tại. Chính sách áp dụng toàn hệ thống.

Mở **Quản trị chức năng** bằng tài khoản có `feature-control:read`. Cấp thêm `feature-control:write` để lưu. Đối số thứ mười tám của `account:create` nhận `read`, `write` hoặc `none`. Qua API, đọc revision ở `GET /api/admin/feature-policies` và gửi `PUT /api/admin/feature-policies/ACTION_LOG` với `{state, revision}`. Phiên đăng nhập có thể xem quyền hiệu lực ở `GET /api/features`.

Chọn **Khóa (chỉ đọc)** để giữ danh sách, chi tiết và số liệu báo cáo. API ghi trả `423 FEATURE_LOCKED`. Chọn **Tắt** để ẩn menu, chặn API Action Log với `403 FEATURE_DISABLED` và báo nhóm Action Log là `UNAVAILABLE`. Chọn **Bật** để tra lại bản ghi đã lưu. Tài khoản có `audit:read:system` xem từng thay đổi đã commit trong **Lịch sử thao tác → Hệ thống**.

Mở **Lịch sử thao tác**, chọn phạm vi Cá nhân hoặc Hệ thống theo quyền, lọc và mở một dòng để đối chiếu tài khoản, thời điểm và giá trị trước/sau. Bộ lọc ngày bao gồm cả hai đầu theo múi giờ trong **Cài đặt cá nhân**. Swagger tại `/docs` mô tả `GET /api/audit-events` và `GET /api/audit-events/:id`. Các ca TC01–TC08 nằm trong `apps/api/test/audit-log.e2e-spec.ts`.

## Kiểm tra

Sau khi đã chạy migration trên DB kiểm thử, đặt `TEST_DATABASE_URL` trỏ tới DB đó. Các test tạo và dọn dữ liệu riêng của chúng.

```bash
pnpm build
pnpm typecheck
TEST_DATABASE_URL="postgresql://jkp:jkp_local@127.0.0.1:25432/jkp?schema=public" pnpm test:api
```

Trên PowerShell, đặt `$env:TEST_DATABASE_URL` trước khi gọi `pnpm test:api`.

Ở môi trường triển khai, đặt `NODE_ENV=production` cho API, `WEB_ORIGIN` là URL HTTPS của web và `API_INTERNAL_URL` trỏ tới API từ web cho cả lúc build và lúc chạy.
