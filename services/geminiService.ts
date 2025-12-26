
import { GoogleGenAI } from "@google/genai";

export async function generateBroadcastSummary(broadcasts: any[]) {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  const model = "gemini-3-flash-preview";
  const prompt = `
    Given the following recent company broadcasts, create a short, professional, and encouraging summary for the dashboard:
    ${JSON.stringify(broadcasts)}
    
    Format the output as a simple paragraph. Keep it under 50 words. Focus on tone: positive and clear.
  `;

  try {
    const response = await ai.models.generateContent({
      model,
      contents: prompt
    });
    return response.text;
  } catch (error) {
    console.error("Gemini Error:", error);
    return "Welcome back! Check out the latest broadcasts for updates.";
  }
}

/**
 * ใช้ OpenStreetMap Nominatim API สำหรับระบุที่อยู่จากพิกัด (ฟรี)
 */
export async function reverseGeocode(lat: number, lng: number) {
  try {
    // กำหนด Accept-Language เป็น th เพื่อให้ได้ชื่อสถานที่ภาษาไทย
    const response = await fetch(
      `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json&accept-language=th`,
      {
        headers: {
          'User-Agent': 'SGDATAPOS-HR-App'
        }
      }
    );
    const data = await response.json();
    
    if (data && data.address) {
      const addr = data.address;
      // พยายามดึงข้อมูลระดับ อำเภอ/เขต และ จังหวัด
      const district = addr.city_district || addr.district || addr.suburb || addr.town || addr.village || "";
      const province = addr.province || addr.state || "";
      
      if (district && province) {
        return `${district}, ${province}`;
      }
      // ถ้าข้อมูลไม่ครบ ให้ส่งกลับแบบสั้นจากชื่อเต็ม
      return data.display_name.split(',').slice(0, 2).join(', ');
    }
    return "ไม่พบข้อมูลสถานที่";
  } catch (error) {
    console.error("Geocode Error:", error);
    return "ระบุพิกัดแล้ว (ประเทศไทย)";
  }
}
