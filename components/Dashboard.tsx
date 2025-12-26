
import React, { useState, useEffect, useMemo } from 'react';
import { User, AttendanceRecord, ScheduleEntry, OTRequest, Broadcast, EntryType, AttendanceStatus, Role } from '../types';
import { generateBroadcastSummary, reverseGeocode } from '../services/geminiService';

interface MainDashboardProps {
  user: User;
  attendances: AttendanceRecord[];
  setAttendances: React.Dispatch<React.SetStateAction<AttendanceRecord[]>>;
  schedules: ScheduleEntry[];
  setSchedules: React.Dispatch<React.SetStateAction<ScheduleEntry[]>>;
  otRequests: OTRequest[];
  setOtRequests: React.Dispatch<React.SetStateAction<OTRequest[]>>;
  broadcasts: Broadcast[];
  setBroadcasts: React.Dispatch<React.SetStateAction<Broadcast[]>>;
  allUsers: User[];
  setAllUsers: React.Dispatch<React.SetStateAction<User[]>>;
  onLogout: () => void;
}

const Dashboard: React.FC<MainDashboardProps> = (props) => {
  const { 
    user, attendances, setAttendances, schedules, setSchedules, 
    otRequests, setOtRequests, broadcasts, setBroadcasts, allUsers, setAllUsers, onLogout 
  } = props;

  const [view, setView] = useState<'HOME' | 'DASHBOARD' | 'ATTENDANCE' | 'SCHEDULE' | 'OT' | 'APPROVALS'>('HOME');
  const [lang, setLang] = useState<'th' | 'en'>('th');
  const [currentTime, setCurrentTime] = useState(new Date());
  const [isTracking, setIsTracking] = useState(false);
  const [aiSummary, setAiSummary] = useState('');
  const [liveLocation, setLiveLocation] = useState<string>('');
  const [monthView, setMonthView] = useState(new Date());

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState('');
  const [newEntry, setNewEntry] = useState<{type: EntryType, desc: string, area?: string, hours?: number}>({type: 'WORK', desc: '', area: '', hours: 0});

  const [otForm, setOtForm] = useState({ 
    date: new Date().toISOString().split('T')[0], 
    startTime: '18:00',
    endTime: '21:00',
    hours: 3.0, 
    reason: '' 
  });

  const isManagement = user.role === 'HR' || user.role === 'ADMIN';

  const t = {
    th: {
      home: "ลงเวลา", dashboard: "แดชบอร์ด", history: "ประวัติ", schedule: "ตารางงาน", otMenu: "OT", approvals: "อนุมัติ",
      checkIn: "เช็คอิน", checkOut: "เช็คเอาท์", now: "เวลาปัจจุบัน", aiBrief: "สรุป AI", detecting: "ระบุพิกัด...",
      ontime: "ตรงเวลา", late: "สาย", absent: "ขาด", work: "ทำงาน", leave: "ลา", wfh: "WFH", ot: "OT", mission: "ภารกิจ",
      hours: "ชม.", save: "บันทึก", cancel: "ยกเลิก", pending: "รอผล", confirmed: "อนุมัติ", rejected: "ปฏิเสธ",
      description: "รายละเอียด", submitOt: "ลงเวลา OT", analyticsTitle: "กิจกรรมทีมวันนี้",
      todayActivity: "วันนี้ใครทำอะไร?", whoIsDoingWhat: "Daily Operations", noActivity: "ไม่มีกิจกรรมวันนี้",
      lang: "EN", startTime: "เริ่ม", endTime: "จบ"
    },
    en: {
      home: "Time", dashboard: "Dashboard", history: "History", schedule: "Calendar", otMenu: "OT", approvals: "Approval",
      checkIn: "Check In", checkOut: "Check Out", now: "Time", aiBrief: "AI Brief", detecting: "Locating...",
      ontime: "On-time", late: "Late", absent: "Absent", work: "Work", leave: "Leave", wfh: "WFH", ot: "OT", mission: "Mission",
      hours: "Hrs", save: "Save", cancel: "Cancel", pending: "Pending", confirmed: "Approved", rejected: "Rejected",
      description: "Detail", submitOt: "Log OT", analyticsTitle: "Team Activity",
      todayActivity: "Today's Feed", whoIsDoingWhat: "Daily Operations", noActivity: "No activity",
      lang: "ไทย", startTime: "Start", endTime: "End"
    }
  };

  const text = t[lang];

  const getTodayDateStr = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  useEffect(() => {
    const start = otForm.startTime.split(':');
    const end = otForm.endTime.split(':');
    if (start.length === 2 && end.length === 2) {
      const hStart = parseInt(start[0]) + parseInt(start[1]) / 60;
      const hEnd = parseInt(end[0]) + parseInt(end[1]) / 60;
      let diff = hEnd - hStart;
      if (diff < 0) diff += 24;
      setOtForm(prev => ({ ...prev, hours: Math.round(diff * 10) / 10 }));
    }
  }, [otForm.startTime, otForm.endTime]);

  const stats = useMemo(() => {
    const todayStr = getTodayDateStr();
    const todayInRecords = attendances.filter(a => 
      new Date(a.timestamp).toLocaleDateString() === new Date().toLocaleDateString() && a.type === 'IN'
    );
    const uniquePresent = new Set(todayInRecords.map(a => a.userId)).size;
    const approvedOT = otRequests.filter(r => r.status === 'APPROVED').reduce((acc, curr) => acc + curr.hours, 0);
    const totalLogs = attendances.filter(a => a.type === 'IN').length;
    const onTimeLogs = attendances.filter(a => a.type === 'IN' && a.status === 'ON_TIME').length;
    const rate = totalLogs > 0 ? Math.round((onTimeLogs / totalLogs) * 100) : 0;
    const todaySchedules = schedules.filter(s => s.date === todayStr);

    return {
      present: uniquePresent,
      late: todayInRecords.filter(a => a.status === 'LATE').length,
      absent: Math.max(0, allUsers.length - uniquePresent),
      onTimeRate: rate,
      totalOT: approvedOT,
      pendingCount: schedules.filter(s => s.status === 'PENDING').length + otRequests.filter(o => o.status === 'PENDING').length,
      todaySchedules
    };
  }, [attendances, allUsers, otRequests, schedules]);

  const calendarDays = useMemo(() => {
    const year = monthView.getFullYear();
    const month = monthView.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const lastDate = new Date(year, month + 1, 0).getDate();
    const days = [];
    for (let i = 0; i < firstDay; i++) days.push(null);
    for (let d = 1; d <= lastDate; d++) days.push(d);
    return days;
  }, [monthView]);

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (view === 'HOME') {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const addr = await reverseGeocode(pos.coords.latitude, pos.coords.longitude);
          setLiveLocation(addr);
        },
        () => setLiveLocation("กรุณาเปิด GPS"),
        { enableHighAccuracy: true }
      );
    }
  }, [view]);

  useEffect(() => {
    async function fetchSummary() {
      const summary = await generateBroadcastSummary(broadcasts.slice(0, 3));
      setAiSummary(summary || "Welcome back SGDataPOS team!");
    }
    fetchSummary();
  }, [broadcasts]);

  const handleAttendance = async (type: 'IN' | 'OUT') => {
    setIsTracking(true);
    navigator.geolocation.getCurrentPosition(async (pos) => {
      const addr = await reverseGeocode(pos.coords.latitude, pos.coords.longitude);
      const now = new Date();
      let status: AttendanceStatus = 'ON_TIME';
      if (type === 'IN' && now.getHours() >= 9) status = 'LATE';

      const record: AttendanceRecord = {
        id: Math.random().toString(36).substr(2, 9),
        userId: user.id, userName: user.name, type, status,
        timestamp: now, location: { lat: pos.coords.latitude, lng: pos.coords.longitude, address: addr }
      };
      setAttendances(prev => [record, ...prev]);
      setIsTracking(false);
      setLiveLocation(addr);
      setView('ATTENDANCE'); 
    }, () => setIsTracking(false), { enableHighAccuracy: true });
  };

  const handleOtSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const req: OTRequest = {
      id: Math.random().toString(36).substr(2, 9),
      userId: user.id, userName: user.name,
      date: otForm.date, startTime: otForm.startTime, endTime: otForm.endTime,
      hours: otForm.hours, reason: otForm.reason, status: 'PENDING'
    };
    setOtRequests(prev => [req, ...prev]);
    setOtForm({ ...otForm, reason: '', hours: 3.0 });
  };

  const updateStatus = (id: string, isSchedule: boolean, status: any) => {
    if (isSchedule) setSchedules(prev => prev.map(s => s.id === id ? { ...s, status } : s));
    else setOtRequests(prev => prev.map(o => o.id === id ? { ...o, status } : o));
  };

  const saveScheduleEntry = () => {
    const entry: ScheduleEntry = {
      id: Math.random().toString(36).substr(2, 9),
      userId: user.id, userName: user.name,
      date: selectedDate, type: newEntry.type, description: newEntry.desc,
      area: newEntry.area, status: 'PENDING'
    };
    setSchedules(prev => [...prev, entry]);
    setIsModalOpen(false);
    setNewEntry({type: 'WORK', desc: '', area: '', hours: 0});
  };

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col font-sans text-gray-900 pb-28 md:pb-0 overflow-x-hidden">
      <style>{`
        .hide-scrollbar::-webkit-scrollbar { display: none; }
        .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
        @keyframes fadeUp { from { transform: translateY(20px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
        .animate-fade-up { animation: fadeUp 0.4s ease-out forwards; }
        .calendar-grid { min-width: 700px; }
      `}</style>

      {/* Navbar */}
      <nav className="bg-white/80 backdrop-blur-xl border-b border-gray-100 px-4 md:px-8 py-4 sticky top-0 z-[60]">
        <div className="max-w-7xl mx-auto flex justify-between items-center">
          <div className="flex items-center gap-3">
            <div className="bg-red-600 w-9 h-9 md:w-11 md:h-11 rounded-xl md:rounded-2xl flex items-center justify-center shadow-lg shadow-red-100">
              <span className="text-white font-black text-xl">S</span>
            </div>
            <div className="hidden sm:block">
              <h1 className="font-black text-xl tracking-tighter leading-none"><span className="text-red-600">SGDATA</span>POS</h1>
              <p className="text-[8px] font-black text-gray-400 uppercase tracking-widest mt-1">Personnel Hub</p>
            </div>
          </div>
          <div className="flex items-center gap-3 md:gap-6">
            <button onClick={() => setLang(lang === 'th' ? 'en' : 'th')} className="text-[10px] font-black bg-gray-100 px-3 py-1.5 rounded-xl border border-gray-200 uppercase">{text.lang}</button>
            <div className="text-right hidden md:block">
               <p className="text-xs font-black text-gray-900">{user.name}</p>
               <p className="text-[8px] text-red-600 font-bold uppercase tracking-widest">{user.role}</p>
            </div>
            <button onClick={onLogout} className="p-2.5 bg-gray-50 rounded-xl text-gray-400 hover:text-red-600 transition-colors">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" /></svg>
            </button>
          </div>
        </div>
      </nav>

      <div className="max-w-7xl mx-auto w-full flex-1 flex flex-col md:flex-row p-4 md:p-8 gap-8">
        {/* Desktop Sidebar */}
        <aside className="hidden md:flex flex-col w-64 gap-2 shrink-0">
          {[
            { id: 'HOME', label: text.home, icon: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z' },
            { id: 'DASHBOARD', label: text.dashboard, icon: 'M4 5a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM4 13a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6zM16 13a1 1 0 011-1h2a1 1 0 011 1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-6z' },
            { id: 'ATTENDANCE', label: text.history, icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2' },
            { id: 'SCHEDULE', label: text.schedule, icon: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 00-2 2z' },
            { id: 'OT', label: text.otMenu, icon: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z' },
          ].map(item => (
            <button key={item.id} onClick={() => setView(item.id as any)} className={`flex items-center gap-4 px-6 py-4 rounded-2xl font-black transition-all group ${view === item.id ? 'bg-red-600 text-white shadow-xl shadow-red-50' : 'text-gray-400 hover:bg-red-50 hover:text-red-600'}`}>
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d={item.icon} /></svg>
              <span className="text-xs uppercase tracking-widest">{item.label}</span>
            </button>
          ))}
          {isManagement && (
            <button onClick={() => setView('APPROVALS')} className={`relative flex items-center gap-4 px-6 py-4 rounded-2xl font-black transition-all group mt-4 ${view === 'APPROVALS' ? 'bg-black text-white' : 'bg-gray-900 text-gray-400 hover:text-white'}`}>
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              <span className="text-xs uppercase tracking-widest">{text.approvals}</span>
              {stats.pendingCount > 0 && <span className="absolute top-4 right-4 bg-red-600 text-white text-[8px] font-black w-5 h-5 flex items-center justify-center rounded-full ring-4 ring-white">{stats.pendingCount}</span>}
            </button>
          )}
        </aside>

        {/* Dynamic Content */}
        <main className="flex-1 min-w-0 space-y-6 md:space-y-8 animate-fade-up">
          {view === 'HOME' && (
            <div className="space-y-6 md:space-y-8">
              <div className="bg-white p-8 md:p-14 rounded-[2.5rem] md:rounded-[4rem] border border-gray-100 shadow-sm flex flex-col items-center justify-center text-center space-y-8 md:space-y-12">
                <div className="space-y-2">
                  <p className="text-[10px] md:text-xs font-black text-gray-400 uppercase tracking-[0.3em]">{text.now}</p>
                  <div className="text-6xl md:text-8xl font-black text-gray-900 tabular-nums tracking-tighter">
                    {currentTime.toLocaleTimeString('th-TH', { hour12: false })}
                  </div>
                </div>

                <div className="px-6 py-3 bg-gray-50 rounded-full border border-gray-100 flex items-center gap-3 max-w-xs md:max-w-md">
                  <div className={`w-3 h-3 rounded-full ${liveLocation ? 'bg-green-500 shadow-lg animate-pulse' : 'bg-orange-500'}`}></div>
                  <p className="text-[10px] md:text-xs font-black text-gray-500 uppercase tracking-widest truncate">{liveLocation || text.detecting}</p>
                </div>

                <div className="flex gap-4 md:gap-6 w-full max-w-lg">
                  <button onClick={() => handleAttendance('IN')} className="flex-1 bg-red-600 text-white font-black py-6 md:py-8 rounded-3xl shadow-2xl shadow-red-200 active:scale-95 transition-all text-xs md:text-sm uppercase tracking-widest">{text.checkIn}</button>
                  <button onClick={() => handleAttendance('OUT')} className="flex-1 border-4 border-red-600 text-red-600 font-black py-6 md:py-8 rounded-3xl active:scale-95 transition-all text-xs md:text-sm uppercase tracking-widest">{text.checkOut}</button>
                </div>
              </div>

              <div className="bg-white p-8 md:p-12 rounded-[2.5rem] md:rounded-[4rem] border border-gray-100 shadow-sm space-y-6">
                <div className="flex items-center gap-3">
                  <div className="w-2 h-7 bg-red-600 rounded-full"></div>
                  <h3 className="font-black uppercase tracking-widest text-xs text-red-600">{text.aiBrief}</h3>
                </div>
                <div className="bg-gray-50 p-6 md:p-10 rounded-[2rem] border border-gray-100/50">
                  <p className="text-gray-900 font-bold italic text-lg md:text-2xl leading-relaxed">"{aiSummary}"</p>
                </div>
              </div>
            </div>
          )}

          {view === 'DASHBOARD' && (
            <div className="space-y-6 md:space-y-8">
              <h2 className="text-4xl md:text-6xl font-black text-gray-900 tracking-tighter">{text.analyticsTitle}</h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-8">
                <div className="bg-white p-8 rounded-[2.5rem] border border-gray-100 shadow-sm">
                  <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Total OT Today</p>
                  <p className="text-4xl md:text-5xl font-black text-red-600">{stats.totalOT} <span className="text-xs">HRS</span></p>
                </div>
                <div className="bg-white p-8 rounded-[2.5rem] border border-gray-100 shadow-sm">
                  <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Active Staff</p>
                  <p className="text-4xl md:text-5xl font-black text-blue-600">{stats.present}</p>
                </div>
                <div className="bg-white p-8 rounded-[2.5rem] border border-gray-100 shadow-sm">
                  <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Punctuality</p>
                  <p className="text-4xl md:text-5xl font-black text-green-600">{stats.onTimeRate}%</p>
                </div>
              </div>

              <div className="bg-white p-8 md:p-12 rounded-[3rem] md:rounded-[4rem] border border-gray-100 shadow-sm">
                <h3 className="font-black text-xl md:text-2xl text-gray-900 mb-8 tracking-tight">{text.todayActivity}</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {stats.todaySchedules.map((s) => (
                    <div key={s.id} className="bg-gray-50 p-6 md:p-8 rounded-[2rem] md:rounded-[2.5rem] border border-gray-100 group transition-all hover:-translate-y-1">
                      <div className="flex justify-between items-start mb-6">
                        <div className="w-12 h-12 bg-white rounded-2xl flex items-center justify-center shadow-sm">
                           <span className="text-xl font-black text-red-600">{s.userName.charAt(0)}</span>
                        </div>
                        <span className={`px-4 py-1.5 rounded-full text-[8px] font-black uppercase tracking-widest ${
                          s.type === 'MISSION' ? 'bg-purple-600 text-white' :
                          s.type === 'WFH' ? 'bg-blue-600 text-white' : 'bg-red-600 text-white'
                        }`}>{s.type}</span>
                      </div>
                      <h4 className="text-lg font-black text-gray-900">{s.userName}</h4>
                      {s.area && (
                        <div className="mt-3 flex items-center gap-2 text-red-600">
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /></svg>
                          <span className="text-[10px] font-black uppercase tracking-widest">{s.area}</span>
                        </div>
                      )}
                      <p className="text-sm text-gray-500 mt-4 italic line-clamp-2">"{s.description}"</p>
                    </div>
                  ))}
                  {stats.todaySchedules.length === 0 && <div className="col-span-full py-20 text-center text-gray-300 font-black uppercase tracking-widest text-xs">{text.noActivity}</div>}
                </div>
              </div>
            </div>
          )}

          {view === 'ATTENDANCE' && (
            <div className="space-y-6 md:space-y-8">
              <h2 className="text-4xl md:text-6xl font-black text-gray-900 tracking-tighter">Attendance History</h2>
              <div className="bg-white rounded-[2.5rem] md:rounded-[4rem] border border-gray-100 shadow-sm overflow-hidden overflow-x-auto hide-scrollbar">
                <table className="w-full text-left min-w-[600px]">
                  <thead className="bg-gray-50/50 border-b border-gray-100">
                    <tr>
                      <th className="px-10 py-8 text-[10px] font-black text-gray-400 uppercase tracking-widest">Employee</th>
                      <th className="px-10 py-8 text-[10px] font-black text-gray-400 uppercase tracking-widest">Record</th>
                      <th className="px-10 py-8 text-[10px] font-black text-gray-400 uppercase tracking-widest">Worksite / GPS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {attendances.map(a => (
                      <tr key={a.id} className="hover:bg-gray-50 transition-colors">
                        <td className="px-10 py-8">
                           <p className="font-black text-gray-900">{a.userName}</p>
                           <p className="text-[9px] text-gray-400 uppercase font-bold tracking-widest">{new Date(a.timestamp).toLocaleDateString()}</p>
                        </td>
                        <td className="px-10 py-8">
                           <div className="flex items-center gap-3">
                              <span className="text-xl font-black tabular-nums">{new Date(a.timestamp).toLocaleTimeString('th-TH', { hour12: false })}</span>
                              <span className={`px-3 py-1 rounded-full text-[8px] font-black uppercase tracking-widest ${a.type === 'IN' ? 'bg-green-100 text-green-600' : 'bg-red-100 text-red-600'}`}>{a.type}</span>
                           </div>
                        </td>
                        <td className="px-10 py-8 max-w-[250px]">
                           <p className="text-xs text-gray-500 italic truncate">{a.location.address || "GPS Signal"}</p>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {view === 'SCHEDULE' && (
            <div className="space-y-6 md:space-y-8">
              <h2 className="text-4xl md:text-6xl font-black text-gray-900 tracking-tighter">{text.schedule}</h2>
              <div className="bg-white rounded-[2.5rem] md:rounded-[4rem] border border-gray-100 shadow-sm overflow-hidden">
                <div className="p-8 bg-gray-900 text-white flex justify-between items-center">
                  <button onClick={() => setMonthView(new Date(monthView.getFullYear(), monthView.getMonth() - 1, 1))} className="text-2xl hover:text-red-500 transition-colors">&larr;</button>
                  <span className="font-black text-lg md:text-xl uppercase tracking-widest">{monthView.toLocaleString(lang === 'th' ? 'th-TH' : 'en-US', { month: 'long', year: 'numeric' })}</span>
                  <button onClick={() => setMonthView(new Date(monthView.getFullYear(), monthView.getMonth() + 1, 1))} className="text-2xl hover:text-red-500 transition-colors">&rarr;</button>
                </div>
                <div className="overflow-x-auto hide-scrollbar">
                  <div className="calendar-grid">
                    <div className="grid grid-cols-7 border-b border-gray-100 bg-gray-50 py-5">
                      {(lang === 'th' ? ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']).map(d => <div key={d} className="text-center text-[10px] font-black text-gray-300 uppercase tracking-widest">{d}</div>)}
                    </div>
                    <div className="grid grid-cols-7">
                      {calendarDays.map((d, i) => {
                        const dateStr = d ? `${monthView.getFullYear()}-${String(monthView.getMonth() + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}` : '';
                        const isToday = dateStr === getTodayDateStr();
                        return (
                          <div key={i} onClick={() => { if(d) { setSelectedDate(dateStr); setIsModalOpen(true); } }} className={`h-28 md:h-36 border-r border-b border-gray-50 p-4 relative ${!d ? 'bg-gray-50/20' : 'cursor-pointer hover:bg-red-50/40'} ${isToday ? 'bg-red-50/30' : ''}`}>
                            {d && (
                              <>
                                <span className={`font-black text-sm ${isToday ? 'text-red-600' : 'text-gray-300'}`}>{d}</span>
                                <div className="mt-2 space-y-1">
                                  {schedules.filter(s => s.date === dateStr).map(s => (
                                    <div key={s.id} className={`text-[7px] font-black p-1 rounded truncate uppercase ${s.type === 'MISSION' ? 'bg-purple-100 text-purple-600' : 'bg-red-100 text-red-600'}`}>
                                      {s.userName.split(' ')[0]}: {s.area || s.type}
                                    </div>
                                  ))}
                                </div>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {view === 'OT' && (
            <div className="space-y-6 md:space-y-8">
              <h2 className="text-4xl md:text-6xl font-black text-gray-900 tracking-tighter">Extra Hours (OT)</h2>
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                <form onSubmit={handleOtSubmit} className="bg-white p-8 md:p-12 rounded-[2.5rem] md:rounded-[3.5rem] border-4 border-red-50 shadow-xl space-y-8">
                  <h3 className="text-2xl font-black text-gray-900 tracking-tight">{text.submitOt}</h3>
                  <div className="space-y-6">
                    <div>
                      <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1 mb-2">Work Date</label>
                      <input type="date" value={otForm.date} onChange={e => setOtForm({...otForm, date: e.target.value})} className="w-full bg-gray-50 border-2 border-gray-100 rounded-2xl p-5 font-black outline-none focus:border-red-600" required />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1 mb-2">{text.startTime}</label>
                        <input type="time" value={otForm.startTime} onChange={e => setOtForm({...otForm, startTime: e.target.value})} className="w-full bg-gray-50 border-2 border-gray-100 rounded-2xl p-5 font-black outline-none" required />
                      </div>
                      <div>
                        <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1 mb-2">{text.endTime}</label>
                        <input type="time" value={otForm.endTime} onChange={e => setOtForm({...otForm, endTime: e.target.value})} className="w-full bg-gray-50 border-2 border-gray-100 rounded-2xl p-5 font-black outline-none" required />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1 mb-2">Total Hours</label>
                      <input type="number" readOnly value={otForm.hours} className="w-full bg-red-50 border-2 border-red-100 rounded-2xl p-6 text-3xl font-black text-red-600" />
                    </div>
                    <div>
                      <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1 mb-2">Justification</label>
                      <textarea rows={3} value={otForm.reason} onChange={e => setOtForm({...otForm, reason: e.target.value})} className="w-full bg-gray-50 border-2 border-gray-100 rounded-2xl p-5 font-black outline-none resize-none" placeholder="Site tasks..." required />
                    </div>
                  </div>
                  <button type="submit" className="w-full bg-red-600 text-white font-black py-6 rounded-2xl shadow-xl active:scale-95 transition-all uppercase tracking-widest text-xs">{text.save}</button>
                </form>

                <div className="lg:col-span-2 bg-white rounded-[2.5rem] md:rounded-[4rem] border border-gray-100 shadow-sm h-full overflow-hidden">
                   <div className="p-10 border-b border-gray-50 bg-gray-50/30">
                     <h3 className="font-black text-xs uppercase tracking-widest text-gray-400">Personal Log</h3>
                   </div>
                   <div className="divide-y divide-gray-50 max-h-[700px] overflow-y-auto hide-scrollbar">
                     {otRequests.filter(o => o.userId === user.id).map(o => (
                       <div key={o.id} className="p-8 flex justify-between items-center hover:bg-gray-50">
                          <div className="space-y-1">
                            <p className="text-xl font-black text-gray-900">{o.date}</p>
                            <p className="text-[10px] text-gray-400 font-bold uppercase">{o.startTime} - {o.endTime}</p>
                            <p className="text-sm text-gray-500 italic max-w-[200px] truncate">"{o.reason}"</p>
                          </div>
                          <div className="text-right">
                             <p className="text-3xl font-black text-red-600">{o.hours}h</p>
                             <span className={`text-[9px] font-black px-3 py-1 rounded-full uppercase tracking-widest ${o.status === 'APPROVED' ? 'bg-green-100 text-green-600' : 'bg-orange-100 text-orange-600'}`}>{o.status}</span>
                          </div>
                       </div>
                     ))}
                   </div>
                </div>
              </div>
            </div>
          )}

          {view === 'APPROVALS' && isManagement && (
            <div className="space-y-12">
              <h2 className="text-4xl md:text-6xl font-black text-gray-900 tracking-tighter">Approval Center</h2>
              <div className="grid grid-cols-1 gap-12">
                <div className="space-y-6">
                  <h3 className="text-[10px] font-black text-gray-400 uppercase tracking-widest px-4 border-l-4 border-red-600">Pending OT</h3>
                  <div className="grid grid-cols-1 gap-6">
                    {otRequests.filter(o => o.status === 'PENDING').map(o => (
                      <div key={o.id} className="bg-white p-8 md:p-12 rounded-[2.5rem] md:rounded-[4.5rem] border-4 border-red-50 shadow-xl flex flex-col md:flex-row justify-between items-center gap-8">
                        <div className="flex-1 space-y-4">
                           <div className="flex items-center gap-4">
                              <span className="bg-red-600 text-white px-4 py-1.5 rounded-full text-[9px] font-black uppercase">OT Log</span>
                              <span className="text-[10px] font-black text-gray-400 uppercase">{o.date}</span>
                           </div>
                           <h3 className="text-3xl font-black text-gray-900">{o.userName}</h3>
                           <p className="text-4xl font-black text-red-600">{o.hours} HRS <span className="text-xs uppercase">({o.startTime}-{o.endTime})</span></p>
                           <p className="bg-gray-50 p-6 rounded-3xl text-sm italic border border-gray-100">"{o.reason}"</p>
                        </div>
                        <div className="flex md:flex-col gap-4 w-full md:w-56">
                           <button onClick={() => updateStatus(o.id, false, 'APPROVED')} className="flex-1 py-5 rounded-2xl bg-red-600 text-white font-black uppercase text-xs">Approve</button>
                           <button onClick={() => updateStatus(o.id, false, 'REJECTED')} className="flex-1 py-5 rounded-2xl bg-gray-100 text-gray-400 font-black uppercase text-xs">Reject</button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-6">
                  <h3 className="text-[10px] font-black text-gray-400 uppercase tracking-widest px-4 border-l-4 border-blue-600">Schedule Changes</h3>
                  <div className="grid grid-cols-1 gap-6">
                    {schedules.filter(s => s.status === 'PENDING').map(s => (
                      <div key={s.id} className="bg-white p-8 md:p-12 rounded-[2.5rem] md:rounded-[4.5rem] border border-gray-100 shadow-sm flex flex-col md:flex-row justify-between items-center gap-8">
                        <div className="flex-1 space-y-4">
                           <div className="flex items-center gap-4">
                              <span className="bg-blue-600 text-white px-4 py-1.5 rounded-full text-[9px] font-black uppercase">{s.type}</span>
                              <span className="text-[10px] font-black text-gray-400 uppercase">{s.date}</span>
                           </div>
                           <h3 className="text-3xl font-black text-gray-900">{s.userName}</h3>
                           {s.area && <p className="text-lg font-black text-blue-600">Location: {s.area}</p>}
                           <p className="bg-gray-50 p-6 rounded-3xl text-sm italic border border-gray-100">"{s.description}"</p>
                        </div>
                        <div className="flex md:flex-col gap-4 w-full md:w-56">
                           <button onClick={() => updateStatus(s.id, true, 'CONFIRMED')} className="flex-1 py-5 rounded-2xl bg-black text-white font-black uppercase text-xs">Confirm</button>
                           <button onClick={() => updateStatus(s.id, true, 'REJECTED')} className="flex-1 py-5 rounded-2xl bg-gray-100 text-gray-400 font-black uppercase text-xs">Reject</button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                {stats.pendingCount === 0 && <div className="py-32 text-center text-gray-300 font-black uppercase text-xs">No pending requests Bro!</div>}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Mobile Nav */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-2xl border-t border-gray-100 flex justify-around items-center py-5 px-4 z-[100] shadow-[0_-10px_40px_rgba(0,0,0,0.05)]">
        {[
          { id: 'HOME', icon: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z' }, 
          { id: 'DASHBOARD', icon: 'M4 5a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM4 13a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6zM16 13a1 1 0 011-1h2a1 1 0 011 1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-6z' }, 
          { id: 'ATTENDANCE', icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2' }, 
          { id: 'SCHEDULE', icon: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 00-2 2z' }, 
          { id: 'OT', icon: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z' }, 
          ...(isManagement ? [{ id: 'APPROVALS', icon: 'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z' }] : []) 
        ].map(v => (
          <button key={v.id} onClick={() => setView(v.id as any)} className={`p-4 rounded-2xl transition-all relative ${view === v.id ? 'bg-red-600 text-white shadow-lg shadow-red-100 scale-110' : 'text-gray-400'}`}>
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d={v.icon} /></svg>
            {v.id === 'APPROVALS' && stats.pendingCount > 0 && <span className="absolute top-2 right-2 w-2 h-2 bg-red-400 rounded-full ring-2 ring-white"></span>}
          </button>
        ))}
      </nav>

      {/* Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-gray-900/60 flex items-center justify-center p-6 z-[200] backdrop-blur-sm">
          <div className="bg-white w-full max-w-md rounded-[2.5rem] p-10 space-y-8 shadow-2xl animate-fade-up">
            <div className="space-y-1">
              <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">New Entry for</p>
              <h3 className="text-3xl font-black text-gray-900 tracking-tighter">{selectedDate}</h3>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {(['WORK', 'MISSION', 'WFH', 'LEAVE'] as EntryType[]).map(t => (
                <button key={t} onClick={() => setNewEntry({...newEntry, type: t})} className={`py-4 rounded-2xl text-[10px] font-black border-2 transition-all uppercase tracking-widest ${newEntry.type === t ? 'border-red-600 bg-red-600 text-white shadow-lg shadow-red-50' : 'border-gray-100 text-gray-400'}`}>{t}</button>
              ))}
            </div>
            <div className="space-y-4">
              <input type="text" value={newEntry.area || ''} onChange={(e) => setNewEntry({...newEntry, area: e.target.value})} className="w-full bg-gray-50 border-2 border-gray-100 rounded-2xl p-5 text-sm font-black focus:border-red-600 outline-none transition-all" placeholder="Workplace (e.g. Site A, Singapore)" />
              <textarea rows={3} value={newEntry.desc} onChange={(e) => setNewEntry({...newEntry, desc: e.target.value})} className="w-full bg-gray-50 border-2 border-gray-100 rounded-2xl p-5 text-sm font-black focus:border-red-600 outline-none transition-all resize-none" placeholder="Activity details..." />
            </div>
            <div className="flex gap-4">
              <button onClick={() => setIsModalOpen(false)} className="flex-1 font-black text-gray-400 text-xs uppercase tracking-widest">Cancel</button>
              <button onClick={saveScheduleEntry} className="flex-[2] bg-red-600 text-white font-black py-5 rounded-2xl shadow-xl active:scale-95 transition-all text-xs uppercase tracking-widest">Post Schedule</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Dashboard;
