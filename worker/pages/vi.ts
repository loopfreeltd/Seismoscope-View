import type { PagesModule } from './types';

const GITHUB = 'https://github.com/loopfreeltd/Seismoscope-View';

const pages: PagesModule = {
  meta: {
    about: {
      title: 'Giới thiệu về Seismoscope Global — giám sát động đất trực tiếp miễn phí',
      description:
        'Seismoscope Global là trang giám sát động đất miễn phí, không quảng cáo, mã nguồn mở, với Địa cầu 3D trực tiếp, dữ liệu USGS và canh thức thắp nến cho các sự kiện lớn.',
    },
    dataSources: {
      title: 'Nguồn dữ liệu — Seismoscope Global',
      description:
        'Nguồn dữ liệu của Seismoscope Global: nguồn động đất trực tiếp từ USGS, ảnh vệ tinh NASA và tọa độ trạm FDSN.',
    },
    howToRead: {
      title: 'Cách đọc bản đồ động đất — Seismoscope Global',
      description:
        'Giải thích độ lớn, cường độ, độ sâu và màu điểm đánh dấu, cùng cách canh thức thắp nến hoạt động.',
    },
  },
  chrome: {
    about: 'Giới thiệu',
    dataSources: 'Nguồn dữ liệu',
    howToRead: 'Cách đọc',
    github: 'GitHub',
    freeForever: 'Miễn phí mãi mãi',
    noAds: 'Không quảng cáo',
    openSource: 'Mã nguồn mở',
  },
  about: `
  <h1>Giới thiệu về Seismoscope Global</h1>
  <p class="lead">Seismoscope Global là trang giám sát động đất trực tiếp miễn phí. Trang hiển thị dữ liệu địa chấn trực tiếp từ USGS trên Địa cầu 3D và mang đến một cách lặng lẽ để thể hiện sự sát cánh khi xảy ra trận động đất lớn.</p>
  <h2>Bạn có thể làm gì</h2>
  <ul>
    <li>Theo dõi động đất trên toàn thế giới trên địa cầu 3D, lọc theo khoảng thời gian và độ lớn.</li>
    <li>Xem độ lớn, độ sâu, tọa độ và các trạm địa chấn gần đó của sự kiện đã chọn.</li>
    <li>Khi có trận động đất từ M6.0 trở lên trong 24 giờ qua, hãy thắp một ngọn nến và chia sẻ thẻ cầu nguyện tưởng niệm.</li>
  </ul>
  <h2>Dữ liệu đến từ đâu</h2>
  <p>Trang đọc nguồn GeoJSON trực tiếp của USGS, ảnh vệ tinh NASA và tọa độ trạm FDSN. <a href="data-sources">Xem đầy đủ các nguồn dữ liệu</a>.</p>
  <h2>Miễn phí và mã nguồn mở</h2>
  <p>Không có quảng cáo và không thu phí, dự án là mã nguồn mở trên <a href="${GITHUB}" rel="noopener">GitHub</a>. Rất hoan nghênh mọi đóng góp và ý tưởng.</p>
  <p><a class="cta" href=".">Mở bản đồ động đất trực tiếp</a></p>
`,
  dataSources: `
  <h1>Nguồn dữ liệu</h1>
  <p class="lead">Mọi thông tin hiển thị trên Seismoscope Global đều đến từ các nguồn khoa học công khai.</p>
  <h2>Động đất</h2>
  <p>Các sự kiện trực tiếp đến từ nguồn tổng hợp của <a href="https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php" rel="noopener">USGS Earthquake Hazards Program</a> (giờ qua, ngày qua, 7 ngày qua, 30 ngày qua). Các nguồn được làm mới mỗi phút và ứng dụng truy vấn mỗi phút một lần.</p>
  <h2>Ảnh Trái Đất</h2>
  <p>Địa cầu sử dụng ảnh ban ngày NASA Blue Marble và ảnh đèn ban đêm NASA Earth Observatory Black Marble (VIIRS).</p>
  <h2>Trạm địa chấn</h2>
  <p>Điểm đánh dấu trạm và cung truyền dữ liệu sử dụng tọa độ từ Global Seismographic Network (FDSN/GSN).</p>
  <h2>Dự phòng ngoại tuyến</h2>
  <p>Nếu không thể truy cập nguồn USGS, ứng dụng sẽ dùng bản chụp dữ liệu mẫu đi kèm và ghi chú là dữ liệu minh họa ngoại tuyến. Những sự kiện mẫu này chỉ mang tính minh họa, không phải dữ liệu trực tiếp.</p>
  <p><a class="cta" href=".">Mở bản đồ động đất trực tiếp</a></p>
`,
  howToRead: `
  <h1>Cách đọc bản đồ động đất</h1>
  <p class="lead">Hướng dẫn nhanh cách đọc địa cầu và dòng sự kiện trực tiếp.</p>
  <h2>Độ lớn và cường độ</h2>
  <p>Độ lớn đo năng lượng giải phóng tại nguồn. Cường độ mô tả mức rung của mặt đất tại một địa điểm cụ thể, phụ thuộc vào độ sâu, khoảng cách và nền đất địa phương. Một trận M5 nông có thể rung mạnh ở gần, trong khi M6 sâu có thể hầu như không cảm nhận được.</p>
  <h2>Điểm đánh dấu sự kiện</h2>
  <p>Màu và kích thước điểm đánh dấu theo độ lớn: xanh dương dưới 3.5, vàng từ 3.5, cam từ 5.0 và đỏ từ 6.0. Vòng nhấp nháy đánh dấu sự kiện đang được chọn, sự kiện này cũng hiển thị trong thẻ "Hiện tại" phía trên chú giải dòng sự kiện.</p>
  <h2>Độ sâu</h2>
  <p>Độ sâu được hiển thị bằng kilômét. Động đất sâu (hàng trăm kilômét) thường gây rung yếu hơn trên bề mặt so với động đất nông cùng độ lớn.</p>
  <h2>Canh thức thắp nến</h2>
  <p>Khi có trận động đất từ M6.0 trở lên trong 24 giờ qua, thanh canh thức sẽ xuất hiện phía trên địa chấn kế. Bạn có thể thắp một ngọn nến cho mỗi sự kiện và mỗi ngày, đồng thời chia sẻ thẻ cầu nguyện tưởng niệm. Tổng số nến toàn cầu được lưu ở phía máy chủ nên mọi người truy cập đều thấy cùng một con số.</p>
  <p><a class="cta" href=".">Mở bản đồ động đất trực tiếp</a></p>
`,
};

export default pages;
