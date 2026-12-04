# Đấu Trường Tri Thức

Website game RPG học tập lớp 10, có hồ sơ người chơi, phiêu lưu, Endless, đấu rank online và bảng xếp hạng chung.

## Chạy trên Windows

1. Cài **Node.js 18 trở lên**: https://nodejs.org/
2. Giải nén toàn bộ thư mục.
3. Nhấp đúp `start.bat`.
4. Trình duyệt mở tại http://localhost:3000.

Hoặc mở Terminal trong thư mục và chạy:

```bash
node server.js
```

Sau đó truy cập http://localhost:3000.

## Chơi cùng người khác

- **Cùng Wi-Fi:** người khác truy cập `http://IP-máy-chạy-server:3000`. Trên Windows có thể xem IP bằng lệnh `ipconfig`.
- **Qua Internet:** đưa thư mục lên GitHub rồi tạo Web Service trên Render (hoặc dịch vụ Node.js tương đương). Build command để trống, Start command: `node server.js`.
- Máy chủ tự dùng biến môi trường `PORT` nếu nền tảng cung cấp.

## Dữ liệu và lưu bảng xếp hạng

- Hồ sơ nhân vật được lưu trong trình duyệt của từng người. Dùng chức năng xuất dữ liệu trong game để sao lưu; xóa dữ liệu trình duyệt có thể làm mất hồ sơ.
- Bảng xếp hạng online được lưu trong `data.json` cạnh máy chủ.
- Nếu triển khai trên nền tảng có ổ đĩa tạm thời, hãy gắn Persistent Disk và đặt `DATA_FILE=/data/data.json` để giữ bảng xếp hạng sau khi khởi động lại.

## Lưu ý

Đấu rank dùng cơ chế ghép trận và tính điểm Elo phía trình duyệt, máy chủ có giới hạn tốc độ và giới hạn mức cập nhật điểm. Đây là biện pháp chống gian lận cơ bản, phù hợp chơi lớp học/câu lạc bộ, không phải hệ thống thi đấu có thưởng.
