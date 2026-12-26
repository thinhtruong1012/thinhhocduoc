# Website Ôn Thi Trắc Nghiệm (SLB-MD)

Website làm đề trắc nghiệm bằng **HTML, CSS, JavaScript thuần**, tối ưu cho điện thoại (**iPhone XS Max**) và máy tính. Không cần backend hay đăng nhập — toàn bộ tiến độ và lịch sử lưu trực tiếp trong `localStorage` của trình duyệt.

## Cấu trúc thư mục
- `index.html`, `style.css`, `app.js`: Mã nguồn giao diện và logic làm bài.
- `de-goc/`: 13 file PDF đề gốc (có đáp án).
- `data/`: `de1.json` … `de13.json` và file danh mục `index.json` (trang chủ tự động đọc).
- `assets/images/`: Hình minh họa trích từ đề gốc (Câu 16 & 17 của Đề 6).
- `scripts/convert_de_goc.py`: Script chuyển đổi đề gốc sang JSON.

## Chạy thử trên máy tính
```bash
cd ~/Downloads/trac-nghiem-web
python3 -m http.server 8765
```
Sau đó mở trình duyệt tại `http://localhost:8765`.

## Thêm đề mới sau này
1. Bỏ file đề mới vào thư mục `de-goc/`.
2. Nhắn trợ lý chuyển đổi (hoặc cập nhật `scripts/convert_de_goc.py` rồi chạy lại) để tạo `data/de14.json` và cập nhật `data/index.json`.
3. Trang chủ sẽ tự hiển thị thẻ đề mới.

## Đưa lên GitHub Pages (mở trên iPhone)
1. Tạo repository mới trên GitHub (ví dụ: `trac-nghiem-slb`, chế độ **Public** hoặc **Private** tuỳ gói).
2. Tải toàn bộ thư mục `trac-nghiem-web` lên nhánh `main` (hoặc push bằng Git).
3. Vào **Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: `main` / `(root)` → Save**.
4. Chờ 1–2 phút, mở đường dẫn `https://<ten-tai-khoan>.github.io/<ten-repo>/` trên Safari của iPhone XS Max → bấm **Chia sẻ → Thêm vào Màn hình chính** để dùng như app!
