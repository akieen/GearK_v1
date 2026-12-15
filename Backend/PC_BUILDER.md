# GearK Build PC

## Chức năng đã triển khai

- `/build-pc`: chọn biến thể theo 8 nhóm; máy mới/nâng cấp; số lượng kit RAM/ổ; linh kiện đã có không tính tiền và không thêm vào đơn.
- Kiểm tra tại backend, phân biệt lỗi, thiếu dữ liệu và cảnh báo ngân sách. Backend lấy facts từ catalog, không tin giá/thông số client.
- Gợi ý các slot còn trống theo ngân sách: tìm kiếm giới hạn, giữ nguyên lựa chọn, không cam kết tối ưu toàn cục.
- Lưu cấu hình trên trình duyệt; chia sẻ bằng URL có phiên bản. Link `build-pc?build=...` cũ vẫn mở góc gaming.
- Thêm bộ vào giỏ trong transaction; gửi lại cùng bộ không cộng trùng. Mỗi giỏ liên kết một bộ PC.
- Kiểm tra lại cùng service tạo đơn COD/VNPay; lưu snapshot tại `orders.pc_build_snapshot`.
- Checkout cho xem cảnh báo và chủ động bỏ liên kết để mua riêng. Quản trị đơn có nút xem kết quả PC tại thời điểm đặt hàng.
- Quản trị → Biến thể → Build PC: nhập/xác minh hồ sơ typed JSON; không thay bảng thông số hiển thị thông thường.

## Chuẩn bị database

Migration mới chỉ thêm `carts.pc_build` và `orders.pc_build_snapshot`, đều LONGTEXT nullable. Cần áp dụng trước khi chạy backend mới vì Prisma đọc các trường này.

- Database có lịch sử migration chuẩn: áp dụng migration `20261215000000_pc_builder` theo quy trình triển khai của dự án.
- Bản local import SQL chưa có lịch sử Prisma: `npm run upgrade:pc-builder`. Script chỉ chấp nhận host local, thêm cột thiếu, không reset hoặc seed dữ liệu.
- Chạy `npm run prisma:generate` sau khi cập nhật schema.
- Frontend: chạy `npm run build` trong thư mục Frontend; restart backend để nạp route mới.

Không chạy `migrate reset` hoặc baseline lại database đang có. Workflow deploy hiện tại chưa tự áp dụng migration/build frontend; cần thực hiện các bước trên khi triển khai phiên bản này.

## Nhập linh kiện thật

1. Tạo danh mục/sản phẩm/biến thể PC qua quản trị, nhập kho theo nghiệp vụ hiện có và bật trạng thái bán hàng.
2. Mở nút Build PC của biến thể; chọn loại linh kiện.
3. Điền các trường đã có nguồn chứng minh; giữ `null` khi chưa biết. Trường `list` là mảng chuỗi, `counts` là object tên đầu nối → số lượng, boolean là true/false/null.
4. Ghi nguồn tài liệu đúng model/revision và ngày kiểm chứng. Chỉ bật “đã xác minh” sau khi đối chiếu.
5. Thử cấu hình trên trang builder; kiểm tra riêng các mục chưa xác minh trước lắp máy.

Hồ sơ lưu ở `specifications.pc_compatibility`, cấu trúc `{schema_version:1,type,verified,source,facts}`. Loại và trường cho phép nằm trong `src/services/pcBuilderSchema.js`. Không suy từ tên sản phẩm hoặc gộp thông số nhiều variant.

Quy ước quan trọng:

- `capacity_gb` là tổng dung lượng **một kit**; `modules` là số thanh của kit. Quantity nhân cả hai.
- `supported_cpu_skus` là SKU CPU đã xác minh mainboard hỗ trợ; `bios_cpu_skus` là SKU được hỗ trợ bởi BIOS đã xác minh của hàng bán. Mainboard khách đã có luôn cần kiểm tra BIOS thực tế.
- Đơn vị: W, mm, GB. Đầu nối dùng cùng tên nhất quán, ví dụ `atx_24`, `eps_8`, `pcie_8`.
- `source` là nguồn thông tin để nhân viên truy vết; không tự tải trang từ nguồn này.
- Không nhập thông số giả để biến trạng thái thành màu xanh. Dữ liệu chưa xác minh không được dùng để kết luận pass.

## Phạm vi và giới hạn rõ ràng

Đây là kiểm tra sơ bộ. MVP dùng luật về socket/danh sách CPU/BIOS, RAM, form factor, GPU dài, tản khí, giao tiếp/số ổ, công suất và đầu nối. Chưa mô hình hóa đầy đủ kích thước đa chiều, lanes, vị trí khe theo model, profile RAM, tản nước hoặc hiệu năng. PC-LANE-01 luôn giữ trạng thái cần kỹ thuật kiểm tra cho cấu hình có ổ; vì vậy chưa có chứng nhận tự động “tương thích toàn diện”.

Người mua phải xác nhận đã đọc các mục unknown trước khi thêm bộ hoàn chỉnh; đây không phải xác nhận kỹ thuật đã giải quyết. Lỗi cứng và thiếu slot bắt buộc vẫn chặn. Nhân viên cần kiểm tra snapshot đơn trước lắp/giao; chưa có workflow ký duyệt kỹ thuật tự động.

Nguồn: tổng công suất khai báo × 1,3 là chính sách ước tính v1, không bảo đảm đáp ứng mọi tải. Kiểm tra cáp/đầu nối và tải thực tế riêng. Facts về layout không thay thế việc kiểm tra bố trí của đúng bộ.

Gợi ý: tối đa 1.200 variant đầu theo ID, 6 ứng viên rẻ mỗi slot và 1.500 nút tìm kiếm. Không tìm được chỉ có nghĩa chưa tìm thấy trong giới hạn này. Không dùng nhận xét/rating để hứa FPS.

Chế độ nâng cấp hiện chọn linh kiện đã có từ catalog; chưa có cơ sở dữ liệu model ngoài catalog. Lưu trên thiết bị không đồng bộ tài khoản. Mỗi giỏ chỉ liên kết một PC; muốn đổi bộ, bỏ liên kết cũ ở checkout rồi điều chỉnh món trong giỏ.

## API

| Endpoint | Quyền |
|---|---|
| GET `/api/pc-builder/catalog?page=1` | Public, chỉ đọc |
| POST `/api/pc-builder/validate` | Public, chỉ đọc |
| POST `/api/pc-builder/suggest` | Public, có giới hạn tần suất riêng |
| GET/POST/DELETE `/api/pc-builder/cart` | Đăng nhập; DELETE chỉ bỏ liên kết |
| GET/PUT `/api/pc-builder/profiles/:id` | Admin/staff |

Build input: `{mode:"new"|"upgrade",budget:0,items:[{variant_id:"123",quantity:1,source:"catalog"|"owned"}]}`. Thêm vào giỏ có `acknowledge_unknown: true` khi cần. ID luôn truyền dạng chuỗi. Giá tại checkout và kiểm tra kho hiện có vẫn là thẩm quyền cuối.

## Kiểm thử

- `npm run test:audit` trong Backend và Frontend.
- `npm run test:pc-integration` trong Backend: tạo database local tên ngẫu nhiên `geark_pc_test_*`, dựng schema từ Prisma, kiểm tra rollback giữa batch, thêm đồng thời, checkout và HTTP; xóa đúng database test đó khi xong. Cần tài khoản MySQL có quyền tạo/xóa database local. Không chạy trên host production.
- Browser: kiểm tra link cũ, cấu hình rỗng, nguồn dữ liệu thiếu, gợi ý không đủ catalog, save/restore và chuyển chế độ. Kết quả API cũ không được hiển thị sau khi lựa chọn thay đổi.

## Rollback

Có thể quay về bản ứng dụng trước; giữ hai cột nullable để bảo toàn snapshot. Không tự xóa dữ liệu/cột. Nếu tắt chức năng PC, vẫn cần xử lý hoặc bỏ liên kết các giỏ PC theo quyết định người mua, không âm thầm coi chúng đã kiểm tra.
