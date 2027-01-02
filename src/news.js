// =========================================================================
// Bili Acoustic — nội dung bài viết mục "Tin tức & ghi chép"
// Mỗi bài: id (dùng trong đường dẫn #tin-tuc/<id>), d (ngày đăng), t (tiêu đề),
// sum (một câu tóm tắt hiện ở danh sách), free (gắn nhãn MIỄN PHÍ), body (HTML).
// Thêm bài mới: chép một khối { ... } và đặt lên đầu danh sách.
// =========================================================================

export const NEWS = [
{
  id:"nam-cham-sat-nitride-ces-2027",
  d:"02.01.2027",
  t:"Nam châm sắt nitride không dùng đất hiếm sắp vào loa: kỹ sư đo kiểm cần để ý gì",
  sum:"Niron Magnetics sẽ đưa nam châm sắt nitride (Fe₁₆N₂) vào củ loa Scan-Speak, loa siêu trầm của soundbar Samsung và củ loa chuyên nghiệp FaitalPRO tại CES 2027. Nếu loại vật liệu này được dùng rộng rãi, bộ giới hạn đo và quy trình kiểm tra nhiệt của dây chuyền có thể phải xem lại.",
  body:`
<p>Theo ecoustics.com (31/12/2026), Niron Magnetics, một công ty ở Minneapolis (Mỹ), sẽ trình diễn nam châm vĩnh cửu làm từ sắt nitride, hoàn toàn không dùng đất hiếm, tại CES 2027 (6 đến 9/1/2027, Las Vegas). Các mẫu trình diễn gồm củ loa Scan-Speak, loa siêu trầm trong một soundbar của Samsung, và hai củ loa trầm mẫu 8 inch và 10 inch làm cùng FaitalPRO (Ý).</p>

<h4>Vì sao chuyện này đáng chú ý</h4>
<p>Bài viết dẫn số liệu năm 2024 của Cơ quan Năng lượng Quốc tế: Trung Quốc chiếm khoảng 94% sản lượng nam châm đất hiếm thiêu kết. Lệnh hạn chế xuất khẩu một số đất hiếm nặng từ tháng 4/2025 cho thấy các hãng loa phụ thuộc vào nguồn này nhiều thế nào. Niron dự kiến bắt đầu sản xuất ở Minnesota năm 2027 (tối đa 1.500 tấn/năm) và xây thêm một nhà máy ở Alabama, nhắm sản xuất năm 2029.</p>

<h4>Thông số hãng công bố</h4>
<p>Theo số liệu FaitalPRO đưa ra (chưa phải số đo độc lập), cả hai củ loa trầm đều 8 Ω, công suất AES 300 W, độ nhạy 91 dB (1 W/1 m), cuộn dây 2,56 inch. Bản 8 inch có Fs 45 Hz, dải 50 Hz đến 6,3 kHz. Bản 10 inch có Fs 40 Hz, dải 40 Hz đến 2,5 kHz. Niron cho rằng từ thông của nam châm ổn định khi nhiệt độ thay đổi. Bài viết cũng ghi rằng con số năng lượng cực đại 36 MGOe chỉ là mục tiêu phát triển, chưa phải thông số đã kiểm chứng của mẫu trình diễn.</p>

<h4>Ý nghĩa với công việc đo kiểm</h4>
<ul>
  <li>Đổi vật liệu nam châm sẽ đổi lực từ (Bl) và có thể làm dịch Fs, độ nhạy, Qts. Một bộ giới hạn đặt theo loa dùng nam châm neodymium khó áp nguyên cho loa dùng sắt nitride. Khi có mẫu, nên đo lại thông số Thiele/Small và đường đáp tuyến trên một lô đủ lớn trước khi đặt giới hạn mới.</li>
  <li>Lời hứa "từ thông ổn định theo nhiệt" là chỗ nên tự kiểm: đo độ nhạy và Bl ở nhiệt độ phòng rồi sau một thời gian chạy công suất cao. Bài viết nhắc rằng cuộn dây nóng lên vẫn gây nén công suất, dù nam châm có ổn định đến đâu.</li>
  <li>Nếu nhà cung cấp chuyển vật liệu giữa chừng, đây là một thay đổi lớn cần làm thủ tục kiểm soát thay đổi, đối chiếu trước và sau bằng cùng một trạm đo.</li>
</ul>
<p>Hiện chưa có số đo độc lập nào. Mình sẽ để ý các bài đo sau CES.</p>

<h4>Nguồn</h4>
<ul>
  <li>ecoustics.com, "Niron Magnetics Challenges China's Grip on Loudspeaker Magnets at CES 2027", 31/12/2026, <a href="https://www.ecoustics.com/news/niron-magnetics-iron-nitride-loudspeakers-ces-2027/" target="_blank" rel="noopener">https://www.ecoustics.com/news/niron-magnetics-iron-nitride-loudspeakers-ces-2027/</a></li>
</ul>
`
},
{
  id:"quy-doi-db-spl-dbv-dbfs",
  d:"12.12.2026",
  t:"Bảng quy đổi dB SPL, dBV và dBFS cho kỹ sư đo kiểm",
  free:true,
  sum:"Ba loại dB hay gặp nhất trên trạm đo, mức tham chiếu của từng loại và cách đổi qua lại khi đọc thông số micro.",
  body:`
<p>Decibel không phải một đơn vị đo, mà là một tỉ số tính theo logarit so với một mức tham chiếu. Vì vậy một con số dB chỉ có nghĩa khi biết nó so với cái gì. Trên trạm đo âm thanh, ba loại dB hay bị lẫn nhất là dB SPL, dBV và dBFS.</p>

<h4>Ba mức tham chiếu cần nhớ</h4>
<ul>
  <li><b>dB SPL</b> (áp suất âm): tham chiếu 20 µPa. L = 20·log<sub>10</sub>(p / 20 µPa). Áp suất 1 Pa tương ứng khoảng 94 dB SPL, đó là lý do bộ hiệu chuẩn micro thường phát 94 dB.</li>
  <li><b>dBV</b> (điện áp): tham chiếu 1 V rms. L = 20·log<sub>10</sub>(V / 1 V). Gần với nó là dBu, tham chiếu 0,7746 V rms, nên dBu = dBV + 2,2 dB.</li>
  <li><b>dBFS</b> (thang số): tham chiếu là mức tối đa mà bộ chuyển đổi số biểu diễn được, nên 0 dBFS là trần và mọi tín hiệu đều mang giá trị âm. Mỗi hãng có thể định nghĩa 0 dBFS hơi khác nhau với tín hiệu sin, nên khi so số liệu giữa hai hệ cần xem định nghĩa trong tài liệu.</li>
</ul>

<h4>Bảng tra nhanh</h4>
<table>
  <thead><tr><th>Áp suất âm</th><th>dB SPL</th></tr></thead>
  <tbody>
    <tr><td>0,02 Pa</td><td>60</td></tr>
    <tr><td>0,2 Pa</td><td>80</td></tr>
    <tr><td>1 Pa</td><td>94</td></tr>
    <tr><td>2 Pa</td><td>100</td></tr>
    <tr><td>20 Pa</td><td>120</td></tr>
  </tbody>
</table>
<table>
  <thead><tr><th>Điện áp (rms)</th><th>dBV</th></tr></thead>
  <tbody>
    <tr><td>1 mV</td><td>−60</td></tr>
    <tr><td>10 mV</td><td>−40</td></tr>
    <tr><td>100 mV</td><td>−20</td></tr>
    <tr><td>0,7746 V</td><td>−2,2 (bằng 0 dBu)</td></tr>
    <tr><td>1 V</td><td>0</td></tr>
  </tbody>
</table>

<h4>Ba quy tắc tính nhẩm</h4>
<ul>
  <li>Áp suất hoặc điện áp gấp đôi: +6 dB. Gấp mười: +20 dB.</li>
  <li>Công suất gấp đôi: +3 dB. Gấp mười: +10 dB.</li>
  <li>Cộng hai nguồn ồn ngang nhau, không tương quan: tổng chỉ tăng 3 dB, không phải gấp đôi con số dB.</li>
</ul>

<h4>Áp dụng khi đọc thông số micro</h4>
<p>Micro analog thường ghi độ nhạy theo dBV/Pa, tức điện áp ra khi đặt trong âm 94 dB SPL. Một micro −38 dBV/Pa cho khoảng 12,6 mV ở 94 dB SPL. Muốn biết điện áp ra ở mức khác, chỉ cần cộng phần chênh: ở 114 dB SPL, điện áp ra là −38 + 20 = −18 dBV, khoảng 126 mV.</p>
<p>Micro số (MEMS ngõ ra PDM hoặc I²S) ghi độ nhạy theo dBFS tại 94 dB SPL, ví dụ −26 dBFS. Con số này cho biết còn khoảng 26 dB trước khi chạm trần thang số, tức micro bắt đầu bị cắt đỉnh quanh 120 dB SPL với tín hiệu sin.</p>
<p>Khi một báo cáo ghi "độ nhạy −42 dB" mà không ghi tham chiếu, hãy hỏi lại trước khi so sánh. Chỉ riêng chênh lệch giữa dBV và dBu đã là 2,2 dB, đủ để đánh giá sai một lô hàng.</p>
`
},
{
  id:"hai-tram-hai-duong-dap-tuyen",
  d:"12.12.2026",
  t:"Cùng một loa, vì sao hai trạm đo cho hai đường đáp tuyến khác nhau",
  sum:"Đọc hình dạng của phần chênh lệch để biết nên tìm nguyên nhân ở micro, fixture hay cài đặt phần mềm.",
  body:`
<p>Tình huống quen thuộc: cùng một con loa mẫu, đo trên trạm A thì đẹp, mang sang trạm B thì đường đáp tuyến lệch vài dB, có đoạn còn chạm giới hạn. Cả hai trạm đều "đúng" theo cách của nó, chỉ là chúng không đo cùng một thứ. Cách nhanh nhất để tìm nguyên nhân là nhìn vào hình dạng của phần chênh lệch.</p>

<h4>Bước 1: lấy đường chênh lệch</h4>
<p>Đo cùng một golden sample trên cả hai trạm, mỗi trạm vài lần có tháo lắp lại, lấy trung bình rồi trừ hai đường cho nhau. Đừng so bằng mắt hai đường chồng lên nhau, vì mắt rất dễ bỏ qua một độ lệch đều toàn dải.</p>

<h4>Bước 2: đọc hình dạng chênh lệch</h4>
<ul>
  <li><b>Lệch đều trên toàn dải:</b> thường đến từ chuỗi đo. Kiểm tra độ nhạy micro bằng bộ hiệu chuẩn, hệ số khuếch đại, mức điện áp kích thích và file bù (compensation) của micro trong phần mềm.</li>
  <li><b>Lệch chủ yếu ở tần số thấp:</b> nghi đến độ kín khí và fixture. Gioăng mòn, loa không ép sát, thể tích phía sau khác nhau giữa hai fixture đều làm thay đổi vùng quanh tần số cộng hưởng Fo và dưới nó.</li>
  <li><b>Gợn lên xuống ở tần số cao:</b> nghi đến vị trí micro và phản xạ. Ở tần cao bước sóng chỉ còn vài centimet, nên lệch khoảng cách hay góc micro một chút, hoặc một bề mặt phản xạ gần micro, đều tạo ra đỉnh và đáy.</li>
  <li><b>Chỉ khác ở độ mịn của đường:</b> xem lại cài đặt phân tích như độ phân giải tần số, kiểu làm mượt (smoothing 1/3 hay 1/12 octave) và loại tín hiệu kích thích.</li>
</ul>

<h4>Bước 3: thống nhất những thứ phải giống nhau</h4>
<ul>
  <li>Khoảng cách và góc micro so với loa, có dưỡng định vị thay vì căn bằng mắt.</li>
  <li>Cùng file cấu hình: mức kích thích, tín hiệu, độ phân giải, làm mượt, file bù micro.</li>
  <li>Hiệu chuẩn micro đầu ca và ghi sổ, để thấy micro nào trôi trước khi nó gây lệch.</li>
  <li>Kiểm tra định kỳ gioăng và mặt tì của fixture, vì đây là chi tiết mòn theo số lần đóng mở.</li>
</ul>

<p>Khi hai trạm đã thống nhất những điểm trên mà vẫn còn lệch nhỏ và ổn định, có thể bù bằng một đường hiệu chỉnh theo golden sample cho từng trạm. Việc bù chỉ nên làm sau cùng, khi đã hiểu vì sao lệch, nếu không nó sẽ che đi một lỗi đang lớn dần.</p>
`
},
{
  id:"tieng-on-nen-hop-cach-am",
  d:"12.12.2026",
  t:"Tiếng ồn nền trong hộp cách âm: đo thế nào, bao nhiêu là đủ",
  sum:"Cách đo nhiễu nền trong điều kiện chạy hàng thật và vì sao với THD, Rub & Buzz thì mức 10 dB là chưa đủ.",
  body:`
<p>Hộp cách âm giúp giảm tiếng ồn xung quanh, nhưng không đưa nó về 0. Câu hỏi thực tế không phải là hộp có kín không, mà là nhiễu còn lại có đủ thấp so với thứ mình đang đo hay không.</p>

<h4>Đo nhiễu nền đúng cách</h4>
<ul>
  <li>Đo bằng chính micro, chính chuỗi đo và cùng cài đặt phân tích mà trạm dùng khi test hàng.</li>
  <li>Đóng nắp hộp như khi chạy hàng và không phát tín hiệu ra loa. Cách đơn giản nhất là chạy một bước chỉ ghi âm, không kích thích.</li>
  <li>Giữ nguyên môi trường sản xuất: quạt, băng tải, khí nén, máy bên cạnh đều chạy. Nhiễu đo lúc chuyền dừng thường đẹp hơn thực tế.</li>
  <li>Đo lặp lại vào vài thời điểm trong ca và vài ca khác nhau, vì nguồn ồn thay đổi theo hoạt động của xưởng.</li>
</ul>

<h4>Bao nhiêu là đủ</h4>
<p>Với hai nguồn không tương quan, nếu tín hiệu cao hơn nhiễu 10 dB thì nhiễu làm kết quả tăng thêm khoảng 0,4 dB. Cách nhau 20 dB thì sai số chỉ còn khoảng 0,04 dB. Vì thế với phép đo đáp tuyến và độ nhạy, mức chênh tối thiểu hay được dùng là 10 dB tại mọi tần số quan tâm, và càng xa càng tốt.</p>
<p>Điểm hay bị bỏ qua: với THD và Rub &amp; Buzz, thứ cần so với nhiễu là các thành phần hài và tiếng méo, không phải tín hiệu chính. THD 1% nghĩa là thành phần méo thấp hơn tín hiệu chính 40 dB. Nếu nhiễu nền chỉ thấp hơn tín hiệu chính 30 dB, trạm sẽ báo méo cao dù loa tốt. Đây là nguồn gốc phổ biến của lỗi giả trên chuyền.</p>

<h4>Đọc phổ nhiễu để tìm nguồn</h4>
<ul>
  <li><b>Tần số rất thấp:</b> thường là rung truyền qua bàn, sàn và khung máy. Xử lý bằng đệm cách rung và tách hộp khỏi băng tải.</li>
  <li><b>Vạch nhọn ở 50 Hz và bội số:</b> nhiễu điện từ nguồn lưới, cần kiểm tra nối đất và đường đi của cáp tín hiệu.</li>
  <li><b>Dải rộng ở tần trung:</b> quạt, khí nén, tiếng người. Kiểm tra khe hở ở cửa hộp, lỗ luồn cáp và gioăng.</li>
  <li><b>Tiếng gõ, xì ngắt quãng:</b> van khí nén, cơ cấu kẹp của chính trạm hoặc trạm bên cạnh.</li>
</ul>

<p>Nếu đã xử lý nguồn ồn mà vẫn chưa đủ, hai hướng còn lại là tăng mức kích thích trong giới hạn loa chịu được, hoặc kéo dài thời gian đo và lấy trung bình. Cả hai đều có cái giá: loa nóng hơn hoặc thời gian chu kỳ dài hơn, nên cần cân đối với năng suất chuyền.</p>
`
},
{
  id:"chon-diem-tan-so-grr",
  d:"12.12.2026",
  t:"Ghi chép: chọn điểm tần số khi làm GRR cho đường đáp tuyến",
  sum:"Đáp tuyến là một đường cong, còn Gage R&R cần từng con số. Chọn điểm nào để kết quả GRR phản ánh đúng quyết định pass/fail.",
  body:`
<p>Gage R&amp;R được thiết kế cho từng đặc tính đo dạng một con số, còn trạm đo âm thanh trả về cả một đường đáp tuyến hàng trăm điểm. Vì vậy trước khi tính %GRR phải chọn ra vài đặc tính đại diện. Chọn sai, kết quả có thể rất đẹp mà trạm vẫn loại nhầm hàng.</p>

<h4>Nên chọn những điểm nào</h4>
<ul>
  <li><b>Điểm quyết định pass/fail:</b> nhìn dữ liệu sản xuất xem đường đo thường tiến gần giới hạn nhất ở đâu. Đó là nơi độ lặp lại của hệ đo ảnh hưởng trực tiếp tới tỉ lệ loại.</li>
  <li><b>Mỗi vùng tần số một điểm:</b> tần thấp, tần trung và tần cao chịu ảnh hưởng của các nguồn biến thiên khác nhau, nên cần ít nhất một điểm ở mỗi vùng.</li>
  <li><b>Điểm nhạy với việc lắp đặt:</b> vùng quanh Fo nhạy với độ kín khí, vùng tần cao nhạy với vị trí micro. Đưa các điểm này vào để GRR phản ánh đúng phần việc của người vận hành.</li>
  <li><b>Các thông số trạm thật sự dùng để đánh giá:</b> độ nhạy trung bình trong một dải, Fo, THD tại tần số kiểm tra.</li>
</ul>

<h4>Nên tránh</h4>
<ul>
  <li>Điểm nằm ngay trên một đỉnh hoặc đáy hẹp và dốc: chỉ cần đường cong xê dịch nhẹ theo trục tần số là giá trị tại điểm đó nhảy mạnh. Ở vùng này nên lấy trung bình trong một dải nhỏ thay cho một điểm đơn.</li>
  <li>Chỉ báo cáo một con số %GRR lớn nhất hoặc trung bình của tất cả các điểm. Hãy báo cáo theo từng điểm để biết vấn đề nằm ở vùng tần số nào.</li>
</ul>

<h4>Thiết kế và đọc kết quả</h4>
<ul>
  <li>Cách bố trí hay dùng là 10 mẫu, 3 người vận hành, mỗi người đo 3 lần. Mẫu nên trải đều trong dải biến thiên thực tế của sản phẩm, không chỉ toàn hàng đẹp.</li>
  <li>Tháo ra và lắp lại mẫu giữa các lần đo. Với trạm âm thanh, việc đặt loa vào fixture thường là nguồn biến thiên lớn nhất, đo liên tục không tháo sẽ che mất nó.</li>
  <li>Khi tính %GRR theo dung sai, dùng đúng giới hạn test tại điểm tần số đó.</li>
  <li>Theo hướng dẫn MSA của AIAG: %GRR dưới 10% là chấp nhận được, từ 10% đến 30% có thể chấp nhận tuỳ mức quan trọng của ứng dụng và chi phí cải tiến, trên 30% là không chấp nhận. Số loại phân biệt được (ndc) nên từ 5 trở lên.</li>
</ul>

<p>Một kết quả GRR xấu ở đúng một vùng tần số thường chỉ thẳng vào nguyên nhân: tần thấp xấu thì xem độ kín fixture, tần cao xấu thì xem cơ cấu định vị micro và loa.</p>
`
},
{
  id:"rub-buzz-bon-nguyen-nhan-linh-kien",
  d:"12.12.2026",
  t:"Rub & Buzz: bốn nguyên nhân hay gặp từ phía linh kiện",
  sum:"Bốn kiểu lỗi cơ khí trong loa gây tiếng cọ, rè và cách tách chúng khỏi lỗi giả do trạm đo.",
  body:`
<p>Rub &amp; Buzz là tên chung cho các tiếng cọ, rè, lạo xạo mà tai nghe được nhưng chỉ số THD thông thường không phản ánh hết. Trước khi kết luận linh kiện lỗi, nên chắc rằng lỗi không đến từ trạm đo. Sau đó, phần lớn trường hợp thuộc một trong bốn nhóm dưới đây.</p>

<h4>1. Cuộn dây cọ vào khe từ</h4>
<p>Cuộn dây bị lệch tâm do dán lệch, do nhện hoặc viền bị biến dạng, hoặc do cuộn dây bị phồng. Lỗi thường rõ nhất ở tần số thấp, quanh và dưới Fo, nơi màng loa dao động với biên độ lớn nhất. Tiếng cọ có tính lặp lại tốt: đo lại vẫn thấy ở cùng vùng tần số.</p>

<h4>2. Dị vật trong khe từ</h4>
<p>Bụi, mạt sắt hoặc vụn keo lọt vào khe từ. Mạt sắt đặc biệt khó chịu vì nam châm giữ chặt nó lại. Tiếng lỗi thường không đều, lúc có lúc không, và có thể thay đổi sau khi gõ nhẹ hoặc lật loa.</p>

<h4>3. Dây dẫn chạm hoặc rung</h4>
<p>Dây nối từ cuộn dây ra cực loa bị căng, chùng hoặc đi sai đường, chạm vào màng hoặc khung khi màng dao động. Lỗi hay xuất hiện ở một dải tần nhất định, nơi dây cộng hưởng.</p>

<h4>4. Keo dán không đều hoặc bị bong</h4>
<p>Mối dán giữa màng và viền, viền và khung, hoặc nắp chống bụi không kín. Phần bị lỏng rung theo màng và tạo tiếng rè. Kiểu lỗi này hay đi kèm với chênh lệch lớn giữa các lô keo hoặc thay đổi điều kiện sấy.</p>

<h4>Tách lỗi linh kiện khỏi lỗi giả của trạm</h4>
<ul>
  <li>Tháo ra, lắp lại và đo lại. Nếu lỗi biến mất, nhiều khả năng nguyên nhân là cách lắp hoặc fixture rung, không phải linh kiện.</li>
  <li>Nghe bằng tai với tín hiệu quét chậm ở vùng tần số bị báo lỗi. Tiếng cọ thật của linh kiện thường nghe thấy được.</li>
  <li>Đo nhiễu nền của trạm ngay sau đó. Mức ồn cao trong lúc đo là nguồn lỗi giả phổ biến nhất.</li>
  <li>Ghi lại vùng tần số bị lỗi cho từng mẫu. Khi gom đủ mẫu, vùng tần số lặp lại sẽ chỉ ra nhóm nguyên nhân để phản hồi về nhà cung cấp linh kiện.</li>
</ul>
`
},
{
  id:"micro-do-troi-do-nhay",
  d:"12.12.2026",
  t:"Micro đo bị trôi độ nhạy: dấu hiệu nhận biết sớm",
  sum:"Micro đo trôi chậm nên khó thấy. Những dấu hiệu trên dữ liệu và thói quen kiểm tra giúp phát hiện trước khi nó làm sai cả lô.",
  body:`
<p>Micro đo hiếm khi hỏng đột ngột. Thường gặp hơn là độ nhạy trôi dần từng chút qua nhiều ngày, đủ nhỏ để không ai để ý nhưng đủ lớn để kéo cả phân bố độ nhạy của sản phẩm lệch về một phía.</p>

<h4>Dấu hiệu trên dữ liệu</h4>
<ul>
  <li>Golden sample đo đầu ca lệch dần theo cùng một hướng qua nhiều ngày, và lệch gần như đều trên toàn dải.</li>
  <li>Tỉ lệ loại về độ nhạy tăng ở một phía, cao hơn giới hạn trên hoặc thấp hơn giới hạn dưới, trong khi các trạm khác chạy cùng lô vẫn bình thường.</li>
  <li>Giá trị trung bình độ nhạy của trạm tách dần khỏi các trạm còn lại trên biểu đồ theo thời gian.</li>
  <li>Kiểm tra bằng bộ hiệu chuẩn 94 dB cho kết quả khác lần ghi trước, dù chưa vượt ngưỡng.</li>
</ul>

<h4>Nguyên nhân thường gặp</h4>
<ul>
  <li>Màng micro bị bám bụi, dính ẩm hoặc bị chạm vào khi vệ sinh, lắp đặt.</li>
  <li>Va đập: rơi micro, kẹp micro quá chặt, đóng nắp hộp mạnh.</li>
  <li>Tiền khuếch đại, nguồn cấp hoặc điện áp phân cực không ổn định.</li>
  <li>Cáp và đầu nối tiếp xúc kém, gây lệch hoặc chập chờn.</li>
  <li>Độ ẩm cao kéo dài trong môi trường đặt trạm.</li>
</ul>

<h4>Thói quen giúp phát hiện sớm</h4>
<ul>
  <li>Kiểm tra bằng bộ hiệu chuẩn mỗi đầu ca và ghi giá trị vào sổ, không chỉ đánh dấu đạt hay không đạt. Chuỗi số liệu mới cho thấy xu hướng.</li>
  <li>Vẽ giá trị đó lên biểu đồ theo thời gian và đặt ngưỡng cảnh báo nhỏ hơn hẳn dung sai độ nhạy của sản phẩm, để có thời gian xử lý trước khi ảnh hưởng tới hàng.</li>
  <li>Nhớ rằng bộ hiệu chuẩn thường chỉ kiểm tra tại 1 kHz. Màng micro bị hư có thể làm thay đổi tần cao mà ở 1 kHz vẫn đúng, nên cần định kỳ so với golden sample trên toàn dải hoặc gửi micro đi hiệu chuẩn.</li>
  <li>Bản thân bộ hiệu chuẩn cũng cần được hiệu chuẩn định kỳ, nếu không mọi phép kiểm tra phía sau đều dựa trên một mốc sai.</li>
</ul>
`
}
];
