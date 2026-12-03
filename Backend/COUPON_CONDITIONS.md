# Voucher có điều kiện

Trong **Quản trị → Mã giảm giá**, form tạo/chỉnh sửa hỗ trợ:

- **Đơn hàng tối thiểu:** tổng tiền hàng theo giá bán hiện tại trước giảm giá, không gồm vận chuyển; để trống tương đương 0.
- **Giảm tối đa:** giới hạn số tiền giảm cho cả voucher phần trăm và số tiền cố định; để trống để bỏ giới hạn.
- **Số lượt mỗi khách:** theo tài khoản đã đăng nhập, số nguyên dương; để trống để không giới hạn.
- **Phạm vi:** tất cả sản phẩm, các sản phẩm được chọn (mọi biến thể), hoặc đúng các danh mục được chọn. Danh mục con không được tự động bao gồm.

Ví dụ: mã giảm 20%, đơn tối thiểu 500.000 ₫, tối đa 100.000 ₫, chỉ áp dụng bàn phím. Giỏ gồm bàn phím 300.000 ₫ và chuột 400.000 ₫ đạt mức đơn tối thiểu nhưng chỉ giảm 60.000 ₫.

Đơn chờ xác nhận và VNPay đang giữ chỗ đều tính lượt sử dụng. Hủy đơn hoặc VNPay hết thời gian giữ chỗ trả lại lượt. Đơn hoàn tiền vẫn tính lượt; hiện hệ thống chưa có quy trình hoàn tiền riêng. Lịch sử `order_coupons` được giữ lại để đối soát. Giới hạn mới xét cả các đơn trước khi thay đổi voucher.

Backend dùng chung bộ tính cho API kiểm tra voucher và tạo đơn COD/VNPay. API kiểm tra nhận `items: [{variant_id, quantity}]` hoặc dùng giỏ của tài khoản đăng nhập khi bỏ qua `items`; không dùng `total_amount`, giá hoặc danh mục từ trình duyệt. Khi giỏ hàng đổi, kết quả voucher cũ không còn được áp dụng ở giao diện. Việc kiểm tra trước không giữ lượt; đặt hàng luôn kiểm tra lại trong giao dịch.

## Cập nhật database

Schema bổ sung sáu cột, giữ nguyên ý nghĩa voucher cũ với giá trị mặc định không giới hạn. File SQL khởi tạo `geark_db.sql` cũng đã có các cột mới.

Với database local đã import SQL và **chưa có lịch sử Prisma migration**, chạy từ `Backend`:

```powershell
npm run upgrade:coupon-conditions
npm run prisma:generate
```

Helper chỉ thêm cột, không reset/seed dữ liệu. Chạy lại khi đủ sáu cột sẽ không thay đổi gì; nếu schema đã cập nhật một phần, helper dừng để kiểm tra thủ công.

Với database khác, áp dụng SQL tại `Backend/prisma/migrations/20261203000000_coupon_conditions/migration.sql` trước khi chạy backend mới. Chỉ dùng `prisma migrate deploy` nếu môi trường đã có lịch sử migration hợp lệ; không chạy migration khởi tạo cũ vào database có sẵn. Sau đó generate Prisma Client và khởi động lại backend. Cập nhật MySQL local không tự cập nhật database của bản triển khai online.

## Kiểm tra

- `Backend`: `npm run test:audit` kiểm tra điều kiện, phạm vi, mức giảm, giá từ database, giới hạn khách và các luồng đơn/VNPay cũ.
- `Backend`: `node test/audit-database.cjs` tạo database tạm riêng trên MySQL local để kiểm tra giao dịch đồng thời, rollback, trả lượt khi hủy/VNPay hết hạn; tự xóa database tạm sau khi chạy.
- `Frontend`: `npm run build` và `npm run test:audit`.
