/* SubSub · หน้าข้อผิดพลาดตอนเริ่มแอป (LIFF/เข้าสู่ระบบไม่สำเร็จ) · components/Fatal.tsx */
export default function Fatal({ message }: { message: string }) {
  return (
    <div className="phone">
      <main className="screen">
        <div className="empty" style={{ minHeight: 320 }}>
          <p>{message}</p>
          <button className="btn primary" style={{ maxWidth: 200, margin: '16px auto 0' }} onClick={() => window.location.reload()}>ลองใหม่</button>
        </div>
      </main>
    </div>
  );
}
