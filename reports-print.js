/**
 * reports-print.js - محرك طباعة إيصالات وتيكتات الشماعات والتقارير
 * محل الأرزاق بالله - مكواة • تصليح • مبيعات • مشتريات • مخزون • مصاريف • مرتبات وأجور
 */

window.Reports = {
  tafqeet(amount) {
    const val = Math.floor(Number(amount) || 0);
    if (val === 0) return 'صفر جنيه مصري فقط لا غير';

    const ones = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة', 'عشرة',
      'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
    const tens = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
    const hundreds = ['', 'مائة', 'مئتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'];

    function convertGroup(n) {
      let str = '';
      const h = Math.floor(n / 100);
      const rem = n % 100;
      if (h > 0) {
        str += hundreds[h];
        if (rem > 0) str += ' و';
      }
      if (rem > 0) {
        if (rem < 20) {
          str += ones[rem];
        } else {
          const o = rem % 10;
          const t = Math.floor(rem / 10);
          if (o > 0) str += ones[o] + ' و';
          str += tens[t];
        }
      }
      return str;
    }

    const thousands = Math.floor(val / 1000);
    const remainder = Math.floor(val % 1000);
    let result = '';

    if (thousands > 0) {
      if (thousands === 1) result += 'ألف';
      else if (thousands === 2) result += 'ألفان';
      else if (thousands >= 3 && thousands <= 10) result += convertGroup(thousands) + ' آلاف';
      else result += convertGroup(thousands) + ' ألف';

      if (remainder > 0) result += ' و';
    }

    if (remainder > 0 || thousands === 0) {
      result += convertGroup(remainder);
    }

    return `فقط وقدره ${result} جنيهاً مصرياً لا غير`;
  },

  // ==============================================================
  // 1. طباعة إيصال استلام العميل وتيكت الشماعة للمحل (مكوة وتصليح)
  // ==============================================================
  printLaundryTicket(orderId) {
    const o = window.DB.data.orders.find(item => item.id === orderId);
    if (!o) return;

    const s = window.DB.data.settings;
    const curr = s.currency || 'ج.م';
    const trackUrl = (window.ERP && window.ERP.getTrackingUrl)
      ? window.ERP.getTrackingUrl(o.ticketNumber || o.id)
      : ((window.location.origin && window.location.origin !== 'null' && window.location.origin !== 'file://')
          ? (window.location.origin + window.location.pathname + '?track=' + (o.ticketNumber || o.id))
          : (window.location.href.split('?')[0] + '?track=' + (o.ticketNumber || o.id)));

    const htmlContent = `
      <!-- ============================================================== -->
      <!-- استيكر 1: استيكر الشماعة لتعليقه على الملابس (مقاس 5 × 2.5 سم)     -->
      <!-- ============================================================== -->
      <div class="sticker-50x25" style="width: 50mm; height: 25mm; max-width: 50mm; max-height: 25mm; padding: 1.2mm 1.8mm; font-family: 'Cairo', 'Tajawal', sans-serif; direction: rtl; text-align: right; color: #000; background: #fff; box-sizing: border-box; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between;">
        <!-- السطر العلوي: اسم المحل + كود التيكت -->
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #000; padding-bottom: 0.8px; line-height: 1;">
          <span style="font-size: 7pt; font-weight: 900; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 28mm;">${s.companyName || 'الأرزاق بالله'}</span>
          <span style="font-size: 7pt; font-family: monospace; font-weight: 900; border: 1px solid #000; padding: 0.5px 3px; border-radius: 2px;">${o.ticketNumber}</span>
        </div>

        <!-- السطر الأوسط البارز: كيو آر كود فوري + بيانات العميل ورقم الشماعة -->
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 1mm; margin: 0.8px 0; line-height: 1.15;">
          <!-- باركود/كيو آر كود تتبع الطلب والمسح الفوري بكاميرا الهاتف -->
          <div style="width: 14mm; height: 14mm; shrink-0; display: flex; align-items: center; justify-content: center;">
            <div style="width: 13.5mm; height: 13.5mm; display: flex; flex-direction: column; align-items: center; justify-content: center; border: 1px dashed #334155; font-family: monospace; font-size: 7px; font-weight: bold; text-align: center; line-height: 1.1;"><span>TRACK</span><span>#${o.ticketNumber || o.id}</span></div>
          </div>

          <div style="flex: 1; overflow: hidden; text-align: right;">
            <div style="font-size: 7.2pt; font-weight: 900; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
              ${o.clientName}
            </div>
            <div style="font-size: 6.5pt; font-weight: bold; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
              ${o.garmentType}
            </div>
          </div>

          <!-- رقم الشماعة بحجم كبير وبارز -->
          <div style="text-align: center; border: 1.5px solid #000; border-radius: 3px; padding: 0.5px 3px; background: #000; color: #fff; min-width: 13mm; shrink-0;">
            <div style="font-size: 4.5pt; font-weight: bold; line-height: 1;">شماعة</div>
            <div style="font-size: 10.5pt; font-family: monospace; font-weight: 900; line-height: 1;">${o.hangerNumber || 'معلق'}</div>
          </div>
        </div>

        <!-- السطر السفلي: موعد التسليم + المتبقي المالي -->
        <div style="display: flex; justify-content: space-between; align-items: center; border-top: 1px dashed #000; padding-top: 0.8px; font-size: 6.5pt; line-height: 1;">
          <span>تسليم: <strong style="font-size: 7pt;" dir="ltr">${window.ERP ? window.ERP.formatDateText(o.dueDate, o.dueTime || '') : (o.dueDate + (o.dueTime ? ' ' + o.dueTime : ''))}</strong></span>
          <span>باقي: <strong style="font-size: 7.5pt; font-family: monospace;">${o.remaining > 0 ? `${o.remaining} ${curr}` : 'خالص ✅'}</strong></span>
        </div>
      </div>

      <!-- ============================================================== -->
      <!-- استيكر 2: إيصال العميل السريع على استيكر 5 × 2.5 سم              -->
      <!-- ============================================================== -->
      <div class="sticker-50x25" style="width: 50mm; height: 25mm; max-width: 50mm; max-height: 25mm; padding: 1.2mm 1.8mm; font-family: 'Cairo', 'Tajawal', sans-serif; direction: rtl; text-align: right; color: #000; background: #fff; box-sizing: border-box; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between;">
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #000; padding-bottom: 0.8px; line-height: 1;">
          <span style="font-size: 7pt; font-weight: 900;">إيصال استلام عميل</span>
          <span style="font-size: 6.2pt; font-family: monospace; font-weight: 900;">🔗 تتبع: ?track=${o.ticketNumber}</span>
        </div>

        <div style="font-size: 6.8pt; line-height: 1.2; margin: 0.5px 0;">
          <div>عميل: <strong>${o.clientName}</strong> (${o.clientPhone || 'بدون هاتف'})</div>
          <div>القطع: <strong>${o.garmentType}</strong></div>
          <div>ميعاد: <strong style="font-size: 7.2pt; text-decoration: underline;" dir="ltr">${window.ERP ? window.ERP.formatDateText(o.dueDate, o.dueTime || '') : (o.dueDate + (o.dueTime ? ' ' + o.dueTime : ''))}</strong> (شماعة: <strong>${o.hangerNumber || 'معلق'}</strong>)</div>
        </div>

        <div style="display: flex; justify-content: space-between; align-items: center; border-top: 1px solid #000; padding-top: 0.8px; font-size: 6.5pt; line-height: 1;">
          <span>إجمالي: ${o.totalCost}</span>
          <span>عربون: ${o.deposit}</span>
          <span style="font-weight: 900; font-size: 7.5pt;">باقي: ${o.remaining > 0 ? `${o.remaining} ${curr}` : 'خالص ✅'}</span>
        </div>
      </div>
    `;

    this.executePrint(htmlContent, `استيكر_مكوة_${o.ticketNumber}`);
  },

  // ==============================================================
  // 2. طباعة فاتورة بيع تفصيلية (DETAILED SALES INVOICE)
  // مقاس 80 مم حراري أو ورق A4/A5 متوافق مع كافة الطابعات
  // ==============================================================
  printRetailReceipt(saleId) {
    let sItem = (window.DB.data.sales || []).find(s => String(s.id).trim().toLowerCase() === String(saleId).trim().toLowerCase());
    if (!sItem) {
      sItem = (window.DB.data.sales || []).find(s => String(s.id).includes(String(saleId)) || String(saleId).includes(String(s.id)));
    }
    if (!sItem) {
      if (window.ERP && window.ERP.showUndoToast) window.ERP.showUndoToast('لم يتم العثور على الفاتورة للطباعة');
      return;
    }

    // عرض الفاتورة فوراً على الشاشة للمعاينة
    if (window.ERP && typeof window.ERP.openViewSaleInvoiceModal === 'function') {
      window.ERP.openViewSaleInvoiceModal(sItem.id);
    }

    const s = window.DB.data.settings || {};
    const curr = s.currency || 'ج.م';
    const totalAmount = Number(sItem.total || sItem.price || 0);
    const paidAmount = Number(sItem.paidAmount !== undefined ? sItem.paidAmount : totalAmount);
    const remainingAmount = Number(sItem.remaining || Math.max(0, totalAmount - paidAmount));

    // استخراج وتنسيق بنود وأصناف الفاتورة
    let items = [];
    if (Array.isArray(sItem.items) && sItem.items.length > 0) {
      items = sItem.items;
    } else {
      items = [{
        name: sItem.itemName || 'ملابس جاهزة',
        qty: Number(sItem.qty || 1),
        price: Number(sItem.price || totalAmount),
        total: totalAmount
      }];
    }

    const itemsRowsHtml = items.map((it, idx) => {
      const itQty = Number(it.qty || 1);
      const itPrice = Number(it.price || 0);
      const itTotal = Number(it.total || (itQty * itPrice));
      return `
        <tr style="border-bottom: 1px dashed #cbd5e1; text-align: center;">
          <td style="padding: 6px 3px; font-weight: bold; width: 24px; font-family: monospace;">${idx + 1}</td>
          <td style="padding: 6px 4px; text-align: right; font-weight: 800;">
            <div style="font-size: 9pt;">${it.name || 'صنف'}</div>
            ${it.category ? `<span style="font-size: 7.5pt; color: #64748b;">(${it.category})</span>` : ''}
          </td>
          <td style="padding: 6px 3px; font-weight: bold; font-family: monospace; font-size: 9.5pt;">${itQty}</td>
          <td style="padding: 6px 4px; font-weight: bold; font-family: monospace;">${itPrice.toLocaleString('ar-EG')}</td>
          <td style="padding: 6px 4px; font-weight: 900; font-family: monospace;">${itTotal.toLocaleString('ar-EG')}</td>
        </tr>
      `;
    }).join('');

    const tafqeetText = this.tafqeet(totalAmount);

    const htmlContent = `
      <div class="detailed-sales-invoice" style="width: 80mm; max-width: 80mm; margin: 0 auto; padding: 4mm 3mm; font-family: 'Cairo', 'Tajawal', system-ui, sans-serif; direction: rtl; text-align: right; color: #0f172a; background: #fff; box-sizing: border-box; line-height: 1.35; font-size: 9pt;">
        
        <!-- ترويسة المحل والشعار -->
        <div style="text-align: center; border-bottom: 2px dashed #000; padding-bottom: 8px; margin-bottom: 8px;">
          <h2 style="margin: 0; font-size: 15pt; font-weight: 900; letter-spacing: -0.5px; color: #000;">${s.companyName || 'محل الأرزاق بالله'}</h2>
          <p style="margin: 2px 0; font-size: 8.5pt; font-weight: 700; color: #334155;">${s.companySubtitle || 'مكواة بالبخار • تصليح وتفصيل ملابس • مبيعات ملابس جاهزة'}</p>
          ${s.address ? `<p style="margin: 2px 0; font-size: 8pt; color: #475569;">📍 ${s.address}</p>` : ''}
          ${s.phone ? `<p style="margin: 2px 0; font-size: 8.5pt; font-weight: 800; font-family: monospace; direction: ltr;">📞 ${s.phone}</p>` : ''}
          
          <div style="display: inline-block; margin-top: 6px; padding: 3px 14px; background: #0f172a; color: #fff; font-size: 9.5pt; font-weight: 900; border-radius: 4px;">
            فاتورة بيع رسمية
          </div>
          <!-- بيانات السجل التجاري والبطاقة الضريبية والقيمة المضافة -->
          <div style="margin-top: 5px; font-size: 7.5pt; color: #334155; font-weight: 700; display: flex; flex-wrap: wrap; justify-content: center; gap: 6px;">
            ${(sItem.commercialRegister || s.commercialRegister) ? `<span><strong>س.ت:</strong> <span dir="ltr" style="font-family: monospace; font-weight: bold;">${sItem.commercialRegister || s.commercialRegister}</span></span>` : ''}
            ${(sItem.taxCard || s.taxCard) ? `<span><strong>ب.ض:</strong> <span dir="ltr" style="font-family: monospace; font-weight: bold;">${sItem.taxCard || s.taxCard}</span></span>` : ''}
            ${(sItem.enableVat && (sItem.vatNumber || s.vatNumber) && Number(sItem.taxAmount) > 0) ? `<span><strong>ض.ق.م:</strong> <span dir="ltr" style="font-family: monospace; font-weight: bold;">${sItem.vatNumber || s.vatNumber}</span></span>` : ''}
          </div>
        </div>

        <!-- بيانات الفاتورة والعميل -->
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 6px 8px; margin-bottom: 8px; font-size: 8.5pt;">
          <div style="display: flex; justify-content: space-between; margin-bottom: 3px;">
            <span><strong>رقم الفاتورة:</strong> <span style="font-family: monospace; font-weight: 900;">#${sItem.id}</span></span>
            <span><strong>طريقة الدفع:</strong> ${sItem.payMethod || 'نقداً'}</span>
          </div>
          <div style="display: flex; justify-content: space-between; margin-bottom: 3px;">
            <span><strong>التاريخ:</strong> <span dir="ltr" style="font-family: monospace; font-weight: bold; unicode-bidi: isolate;">${window.ERP ? window.ERP.formatDateText(sItem.date) : sItem.date}</span></span>
            <span><strong>الوقت:</strong> <span dir="ltr" style="font-family: monospace; font-weight: bold; unicode-bidi: isolate;">${sItem.time || ''}</span></span>
          </div>
          <div style="border-top: 1px dotted #cbd5e1; padding-top: 3px; margin-top: 3px;">
            <span><strong>اسم العميل:</strong> ${sItem.clientName || 'عميل صالة / نقدي'}</span>
          </div>
        </div>

        <!-- جدول الأصناف التفصيلي -->
        <table style="width: 100%; border-collapse: collapse; font-size: 8.5pt; margin-bottom: 8px;">
          <thead>
            <tr style="background: #f1f5f9; border-top: 1.5px solid #000; border-bottom: 1.5px solid #000; text-align: center;">
              <th style="padding: 5px 2px; width: 24px;">م</th>
              <th style="padding: 5px 4px; text-align: right;">الصنف والبيان</th>
              <th style="padding: 5px 2px; width: 35px;">العدد</th>
              <th style="padding: 5px 4px; width: 50px;">السعر</th>
              <th style="padding: 5px 4px; width: 55px;">الإجمالي</th>
            </tr>
          </thead>
          <tbody>
            ${itemsRowsHtml}
          </tbody>
        </table>

        <!-- ملخص الحساب والإجماليات -->
        <div style="border-top: 2px dashed #000; padding-top: 6px; margin-bottom: 8px;">
          <div style="display: flex; justify-content: space-between; font-size: 8.5pt; margin-bottom: 3px;">
            <span>عدد الأصناف المباعة:</span>
            <span style="font-weight: 800; font-family: monospace;">${items.reduce((acc, it) => acc + Number(it.qty || 1), 0)} قطعة</span>
          </div>
          <div style="display: flex; justify-content: space-between; font-size: 11pt; font-weight: 900; background: #f1f5f9; padding: 6px 8px; border-radius: 4px; border: 1.5px solid #000; margin: 4px 0;">
            <span>المبلغ الإجمالي المستحق:</span>
            <span style="font-family: monospace; color: #000;">${totalAmount.toLocaleString('ar-EG')} ${curr}</span>
          </div>
          <div style="display: flex; justify-content: space-between; font-size: 8.5pt; margin-bottom: 2px;">
            <span>المبلغ المدفوع:</span>
            <span style="font-weight: 800; font-family: monospace;">${paidAmount.toLocaleString('ar-EG')} ${curr}</span>
          </div>
          ${remainingAmount > 0 ? `
          <div style="display: flex; justify-content: space-between; font-size: 9pt; font-weight: 900; color: #e11d48; margin-bottom: 2px;">
            <span>المتبقي على العميل:</span>
            <span style="font-family: monospace;">${remainingAmount.toLocaleString('ar-EG')} ${curr}</span>
          </div>` : ''}
          
          <!-- تفقيط المبلغ كتابة -->
          <div style="font-size: 8pt; font-weight: bold; color: #334155; text-align: center; margin-top: 4px; padding: 4px; background: #fafafa; border-radius: 3px; border: 1px dashed #e2e8f0;">
            فقط ${tafqeetText}
          </div>
        </div>

        <!-- الشروط والسياسات وتذييل الفاتورة -->
        <div style="border-top: 1.5px dashed #000; padding-top: 6px; text-align: center; font-size: 7.5pt; color: #475569;">
          <p style="margin: 2px 0; font-weight: bold; color: #0f172a;">* البضاعة المباعة ترد وتستبدل خلال 14 يوماً مع إحضار أصل الفاتورة وبحالتها الأصلية.</p>
          <p style="margin: 3px 0; font-size: 8.5pt; font-weight: 900; color: #000;">شكراً لزيارتكم ونسعد بخدمتكم دائماً 🙏</p>
          <div style="margin-top: 5px; font-family: monospace; font-size: 7pt; color: #94a3b8;">
            نظام الأرزاق بالله لإدارة المحلات
          </div>
        </div>

      </div>
    `;

    this.executePrint(htmlContent, `فاتورة_بيع_${sItem.id}`, 'thermal');
  },

  // طباعة استيكر بيع مصغر 50×25 مم (خيار إضافي للصق على الكيس)
  printRetailSticker(saleId) {
    let sItem = (window.DB.data.sales || []).find(s => String(s.id).trim().toLowerCase() === String(saleId).trim().toLowerCase());
    if (!sItem) {
      sItem = (window.DB.data.sales || []).find(s => String(s.id).includes(String(saleId)) || String(saleId).includes(String(s.id)));
    }
    if (!sItem) return;

    const s = window.DB.data.settings;
    const curr = s.currency || 'ج.م';

    const itemsSummary = (sItem.items && Array.isArray(sItem.items) && sItem.items.length > 0)
      ? sItem.items.map(it => `${it.name} (${it.qty})`).join(' + ')
      : (sItem.itemName || 'ملابس جاهزة');

    const htmlContent = `
      <div class="sticker-50x25" style="width: 50mm; height: 25mm; max-width: 50mm; max-height: 25mm; padding: 1.2mm 1.8mm; font-family: 'Cairo', 'Tajawal', sans-serif; direction: rtl; text-align: right; color: #000; background: #fff; box-sizing: border-box; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between;">
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #000; padding-bottom: 0.8px; line-height: 1;">
          <span style="font-size: 7.2pt; font-weight: 900;">${s.companyName || 'الأرزاق بالله'}</span>
          <span style="font-size: 6.5pt; font-family: monospace; font-weight: bold;">#${sItem.id}</span>
        </div>

        <div style="font-size: 6.8pt; line-height: 1.25; margin: 0.5px 0;">
          <div style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;"><strong>الصنف:</strong> ${itemsSummary}</div>
          <div><strong>العميل:</strong> ${sItem.clientName || 'نقدي'} | <strong>التاريخ:</strong> ${sItem.date || new Date().toISOString().slice(0, 10)}</div>
        </div>

        <div style="display: flex; justify-content: space-between; align-items: center; border-top: 1.2px solid #000; padding-top: 0.8px; font-size: 6.8pt; line-height: 1;">
          <span>فاتورة بيع</span>
          <span style="font-size: 8.5pt; font-weight: 900; font-family: monospace;">${sItem.totalAmount || sItem.total || 0} ${curr}</span>
        </div>
      </div>
    `;

    this.executePrint(htmlContent, `استيكر_بيع_${sItem.id}`, 'sticker');
  },

  // ==============================================================
  // 3. طباعة استيكر سند صرف أجور ويوميات (مقاس 5 × 2.5 سم)
  // ==============================================================
  printSalaryVoucher(salaryId) {
    const sal = window.DB.data.salaries.find(w => w.id === salaryId);
    if (!sal) return;

    const s = window.DB.data.settings;
    const curr = s.currency || 'ج.م';

    const htmlContent = `
      <div class="sticker-50x25" style="width: 50mm; height: 25mm; max-width: 50mm; max-height: 25mm; padding: 1.2mm 1.8mm; font-family: 'Cairo', 'Tajawal', sans-serif; direction: rtl; text-align: right; color: #000; background: #fff; box-sizing: border-box; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between;">
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #000; padding-bottom: 0.8px; line-height: 1;">
          <span style="font-size: 7.2pt; font-weight: 900;">سند صرف أجر</span>
          <span style="font-size: 6.5pt; font-family: monospace;">#${sal.id}</span>
        </div>

        <div style="font-size: 6.8pt; line-height: 1.2; margin: 0.5px 0;">
          <div>الصنايعي: <strong>${sal.workerName}</strong> (${sal.role || 'عامل'})</div>
          <div>النوع: ${sal.type === 'advance' ? 'سلفة' : sal.type === 'bonus' ? 'مكافأة' : 'يومية/راتب'} | <span dir="ltr">${window.ERP ? window.ERP.formatStandardDate(sal.date) : sal.date}</span></div>
        </div>

        <div style="display: flex; justify-content: space-between; align-items: center; border-top: 1.2px solid #000; padding-top: 0.8px; font-size: 6.8pt; line-height: 1;">
          <span>المبلغ المنصرف:</span>
          <span style="font-size: 9pt; font-weight: 900; font-family: monospace;">${sal.amount} ${curr}</span>
        </div>
      </div>
    `;

    this.executePrint(htmlContent, `استيكر_أجر_${sal.id}`);
  },

  
  // ==============================================================
  // 4. تقرير تقفيل الوردية اليومية للكاشير (SHIFT Z-REPORT)
  // يطبع على استيكر 5 × 2.5 سم لدرج الكاش وتسليم الشيفت
  // ==============================================================
  printShiftZReport() {
    const summary = window.DB.getFinancialSummary();
    const tr = window.DB.data.treasury || {};
    const s = window.DB.data.settings;
    const curr = s.currency || 'ج.م';
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const timeStr = now.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });

    const htmlContent = `
      <!-- استيكر تقفيل وردية الكاشير 5 × 2.5 سم -->
      <div class="sticker-50x25" style="width: 50mm; height: 25mm; max-width: 50mm; max-height: 25mm; padding: 1.2mm 1.8mm; font-family: 'Cairo', 'Tajawal', sans-serif; direction: rtl; text-align: right; color: #000; background: #fff; box-sizing: border-box; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between;">
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1.2px solid #000; padding-bottom: 0.8px; line-height: 1;">
          <span style="font-size: 7.2pt; font-weight: 900;">تقفيل وردية (Z-Report)</span>
          <span style="font-size: 6.2pt; font-family: monospace;">${timeStr}</span>
        </div>

        <div style="font-size: 6.5pt; line-height: 1.25; margin: 0.5px 0;">
          <div style="display: flex; justify-content: space-between;">
            <span>درج الكاش: <strong>${Number(tr.cashBalance || 0).toLocaleString()} ${curr}</strong></span>
            <span>فودافون: <strong>${Number(tr.vodafoneCash || 0).toLocaleString()}</strong></span>
          </div>
          <div style="display: flex; justify-content: space-between;">
            <span>إنستاباي: <strong>${Number(tr.instaPay || 0).toLocaleString()} ${curr}</strong></span>
            <span>جاهز معلق: <strong>${summary.readyHangersCount}</strong></span>
          </div>
        </div>

        <div style="display: flex; justify-content: space-between; align-items: center; border-top: 1.2px solid #000; padding-top: 0.8px; font-size: 6.8pt; line-height: 1;">
          <span>السيولة الكلية:</span>
          <span style="font-size: 8.5pt; font-weight: 900; font-family: monospace;">${summary.totalLiquid.toLocaleString()} ${curr}</span>
        </div>
      </div>
    `;

    this.executePrint(htmlContent, `تقفيل_وردية_${dateStr}`);
  },

  exportToExcel(type) {
    if (typeof XLSX === 'undefined') {
      if (window.ERP && window.ERP.showUndoToast) window.ERP.showUndoToast('⚠️ مكتبة الإكسيل قيد التحميل، يرجى المحاولة بعد قليل');
      return;
    }

    let dataToExport = [];
    let fileName = `محل_الأرزاق_بالله_${type}_${new Date().toISOString().slice(0, 10)}.xlsx`;

    if (type === 'orders') {
      fileName = `سجل_المكوى_والتفصيل_${new Date().toISOString().slice(0, 10)}.xlsx`;
      dataToExport = window.DB.data.orders.map(o => ({
        'رقم التيكت': o.ticketNumber || '',
        'رقم الشماعة': o.hangerNumber || '',
        'اسم العميل': o.clientName || '',
        'رقم التليفون': o.clientPhone || '',
        'القطع والخدمات': o.garmentType || '',
        'تاريخ الاستلام': o.dateReceived || '',
        'موعد التسليم': o.dueDate || '',
        'إجمالي الحساب': Number(o.totalCost) || 0,
        'المدفوع / عربون': Number(o.paidAmount !== undefined ? o.paidAmount : o.deposit) || 0,
        'المتبقي': Number(o.remaining) || 0,
        'الحالة': o.status || '',
        'ملاحظات': o.notes || ''
      }));
    } else if (type === 'sales') {
      dataToExport = [];
      (window.DB.data.sales || []).forEach(s => {
        if (s.items && Array.isArray(s.items) && s.items.length > 0) {
          s.items.forEach(it => {
            dataToExport.push({
              'كود الفاتورة': s.id,
              'التاريخ': s.date,
              'الوقت': s.time || '',
              'العميل': s.clientName || 'عميل صالة',
              'اسم الصنف': it.name || it.itemName || s.itemName,
              'الكمية': Number(it.qty) || 1,
              'سعر القطعة': Number(it.price || it.unitPrice || 0),
              'إجمالي البند': Number(it.total || ((Number(it.qty) || 1) * (Number(it.price || it.unitPrice) || 0))),
              'طريقة الدفع': s.payMethod || 'كاش',
              'إجمالي الفاتورة الكاملة': s.total
            });
          });
        } else {
          dataToExport.push({
            'كود الفاتورة': s.id,
            'التاريخ': s.date,
            'الوقت': s.time || '',
            'العميل': s.clientName || 'عميل صالة',
            'اسم الصنف': s.itemName,
            'الكمية': Number(s.qty) || 1,
            'سعر القطعة': Number(s.price) || Number(s.total) || 0,
            'إجمالي البند': Number(s.total) || 0,
            'طريقة الدفع': s.payMethod || 'كاش',
            'إجمالي الفاتورة الكاملة': s.total
          });
        }
      });
    } else if (type === 'inventory') {
      const stagnantItems = window.DB.getStagnantItems ? window.DB.getStagnantItems(30) : [];
      const stagnantIds = new Set(stagnantItems.map(i => i.id));

      dataToExport = window.DB.data.inventory.map(i => {
        const openingStock = window.ERP && window.ERP.getItemOpeningStock ? window.ERP.getItemOpeningStock(i) : (i.openingStock || i.initialStock || 0);
        const purchased = window.ERP && window.ERP.getItemPurchasesOnlyQty ? window.ERP.getItemPurchasesOnlyQty(i) : 0;
        const sold = window.ERP && window.ERP.getItemSoldQty ? window.ERP.getItemSoldQty(i) : 0;
        return {
          'كود الصنف': i.code || i.id,
          'اسم الصنف': i.name,
          'الفئة': i.category,
          'الشريك / الملكية': i.partnerName || 'ملك المحل',
          'سعر الشراء / التكلفة': i.costPrice,
          'سعر البيع': i.sellPrice || 0,
          'رصيد أول المدة': openingStock,
          'المشتريات (الوارد)': purchased,
          'المبيعات (المنصرف)': sold,
          'الرصيد المتبقي الحالي': i.stock,
          'حد الطلب الأدنى': i.minStock,
          'الوحدة': i.unit || 'قطعة',
          'قيمة المخزون بسعر التكلفة': (Number(i.costPrice) || 0) * (Number(i.stock) || 0),
          'حالة الرصيد': (Number(i.stock) || 0) <= (Number(i.minStock) || 0) ? '⚠️ قارب على النفاد' : 'متوفر',
          'حالة الركود': stagnantIds.has(i.id) ? '💤 راكد (لم يُبع منذ 30 يوماً)' : 'نشط'
        };
      });
    } else if (type === 'purchases') {
      dataToExport = window.DB.data.purchases.map(p => ({
        'كود الشراء': p.id,
        'التاريخ': p.date,
        'المورد': p.supplierName,
        'الصنف / المستلزمات': p.itemName,
        'الكمية': p.qty,
        'الإجمالي': p.total,
        'طريقة الدفع': (p.payMethod === 'نقدي وتحويل' || (p.cashPaid > 0 && p.transferPaid > 0)) ? ('نقدي ' + (p.cashPaid || 0) + ' + ' + (p.transferChannel || 'تحويل') + ' ' + (p.transferPaid || 0)) : (p.payMethod || 'كاش'),
        'ملاحظات': p.notes
      }));
    } else if (type === 'expenses') {
      dataToExport = window.DB.data.expenses.map(e => ({
        'كود المصروف': e.id,
        'التاريخ': e.date,
        'نوع المصروف': e.type === 'home' ? '🏠 منزلي / شخصي' : '🏪 مصروف محل تشغيلي',
        'البند': e.category,
        'المبلغ': e.amount,
        'ملاحظات': e.notes
      }));
    } else if (type === 'salaries') {
      dataToExport = window.DB.data.salaries.map(w => ({
        'كود السند': w.id,
        'التاريخ': w.date,
        'اسم العامل / الصنايعي': w.workerName,
        'نوع الأجر': w.type,
        'المبلغ': w.amount,
        'ملاحظات': w.notes
      }));
    } else if (type === 'clients') {
      const clients = window.ERP && window.ERP.getClientsList ? window.ERP.getClientsList() : [];
      dataToExport = clients.map(c => ({
        'اسم العميل': c.name,
        'رقم التليفون': c.phone || 'غير مسجل',
        'عدد الطلبات الإجمالي': c.ordersCount,
        'إجمالي المعاملات (ج.م)': c.totalCost,
        'المسدد': c.totalPaid,
        'المتبقي والديون (ج.م)': c.totalRemaining,
        'حالة العميل': c.totalRemaining > 0 ? '⚠️ عليه بواقي معلقة' : 'خالص ✅',
        'آخر زيارة / طلب': c.lastOrderDate || '-'
      }));
    } else if (type === 'profit_report') {
      const p = this.calculateProfitsForPeriod ? this.calculateProfitsForPeriod(this.currentProfitPeriod || 'daily') : window.DB.getFinancialSummary();
      dataToExport = [
        { 'البيان': 'الفترة المحددة', 'القيمة': this.currentProfitPeriod || 'يومي' },
        { 'البيان': 'إيراد المكوة والتصليح المحصل', 'القيمة': p.pressIncome || p.totalServicesCollected || 0 },
        { 'البيان': 'مبيعات الملابس الجاهزة', 'القيمة': p.salesIncome || p.totalSales || 0 },
        { 'البيان': 'إجمالي الإيرادات الداخلة', 'القيمة': p.totalIncome || 0 },
        { 'البيان': 'مشتريات البضاعة والمستلزمات', 'القيمة': p.purchases || p.totalPurchases || 0 },
        { 'البيان': 'مصاريف المحل التشغيلية', 'القيمة': p.shopExpenses || 0 },
        { 'البيان': 'أجور ومرتبات ويوميات العمال', 'القيمة': p.salaries || p.totalSalaries || 0 },
        { 'البيان': 'صافي ربح المحل التشغيلي (قبل مصاريف البيت)', 'القيمة': p.operatingProfit || 0 },
        { 'البيان': 'مسحوبات ومصاريف المنزل الشخصية', 'القيمة': p.homeExpenses || 0 },
        { 'البيان': 'الفائض النقدي الفعلي النهائي بعد مصاريف البيت', 'القيمة': p.netProfit || 0 },
        { 'البيان': 'نسبة الربح التشغيلي', 'القيمة': `${p.profitMargin || 0}%` }
      ];
    } else if (type === 'shift_summary') {
      const summary = window.DB.getFinancialSummary();
      dataToExport = [
        { 'البيان': 'إجمالي دخل المكوة والتصليح المحصل', 'المبلغ (ج.م)': summary.totalServicesCollected },
        { 'البيان': 'إجمالي مبيعات الملابس الجاهزة', 'المبلغ (ج.م)': summary.totalSales },
        { 'البيان': 'إجمالي كل الإيرادات الداخلة', 'المبلغ (ج.م)': summary.totalIncome },
        { 'البيان': 'إجمالي مشتريات البضاعة والمستلزمات', 'المبلغ (ج.م)': summary.totalPurchases },
        { 'البيان': 'إجمالي مصاريف المحل التشغيلية', 'المبلغ (ج.م)': summary.shopExpenses },
        { 'البيان': 'إجمالي مسحوبات ومصاريف المنزل الشخصية', 'المبلغ (ج.م)': summary.homeExpenses },
        { 'البيان': 'إجمالي أجور ومرتبات ويوميات العمال', 'المبلغ (ج.م)': summary.totalSalaries },
        { 'البيان': 'صافي ربح نشاط المحل التشغيلي (قبل مصاريف البيت)', 'المبلغ (ج.م)': summary.operatingProfit },
        { 'البيان': 'إجمالي كل المصروفات الخارجة (محل + منزل)', 'المبلغ (ج.م)': summary.totalOutflow },
        { 'البيان': 'صافي الفائض النقدي النهائي بعد مصاريف البيت', 'المبلغ (ج.م)': summary.netProfit },
        { 'البيان': 'بواقي فلوس عند الزباين على الشماعات', 'المبلغ (ج.م)': summary.pendingClientDebt },
        { 'البيان': 'رأس مال البضاعة والمخزون الحالي', 'المبلغ (ج.م)': summary.totalStockCost },
        { 'البيان': 'قيمة البضاعة الراكدة المجمدة', 'المبلغ (ج.م)': summary.stagnantValue },
        { 'البيان': 'رصيد درج الكاش بالمحل', 'المبلغ (ج.م)': summary.cashBalance },
        { 'البيان': 'رصيد فودافون كاش وإنستاباي', 'المبلغ (ج.م)': summary.bankBalance }
      ];
    }

    const ws = XLSX.utils.json_to_sheet(dataToExport);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'تقرير');
    XLSX.writeFile(wb, fileName);
  },

  // ==============================================================
  // 7. محرك تحليلات الأرباح والرسوم البيانية المتقدمة
  // ==============================================================
  currentProfitPeriod: 'daily',
  _profitCharts: {},

  setProfitPeriod(period) {
    this.currentProfitPeriod = period;
    document.querySelectorAll('.profit-period-btn').forEach(btn => {
      if (btn.dataset.period === period) {
        btn.classList.add('bg-white', 'text-blue-700', 'shadow-xs', 'font-black');
        btn.classList.remove('text-slate-600');
        if (period === 'seasonal') {
          btn.classList.add('bg-amber-100', 'text-amber-900', 'border', 'border-amber-300');
        }
      } else {
        btn.classList.remove('bg-white', 'text-blue-700', 'shadow-xs', 'font-black', 'bg-amber-100', 'text-amber-900', 'border', 'border-amber-300');
        btn.classList.add('text-slate-600');
      }
    });
    this.renderReportsTab();
  },

  calculateProfitsForPeriod(period) {
    const orders = window.DB.data.orders || [];
    const sales = window.DB.data.sales || [];
    const purchases = window.DB.data.purchases || [];
    const expenses = window.DB.data.expenses || [];
    const salaries = window.DB.data.salaries || [];

    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);

    // دالة فحص مطابقة التاريخ حسب الفترة
    const isDateInPeriod = (dateStr) => {
      if (!dateStr) return false;
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return false;

      if (period === 'daily') {
        return dateStr.startsWith(todayStr);
      } else if (period === 'weekly') {
        const diffDays = (now - d) / (1000 * 60 * 60 * 24);
        return diffDays >= 0 && diffDays <= 7;
      } else if (period === 'monthly') {
        return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
      } else if (period === 'semi-annual') {
        const diffMonths = (now.getFullYear() - d.getFullYear()) * 12 + (now.getMonth() - d.getMonth());
        return diffMonths >= 0 && diffMonths < 6;
      } else if (period === 'annual') {
        return d.getFullYear() === now.getFullYear();
      } else if (period === 'seasonal') {
        // مواسم المحل: فحص آخر 90 يوماً وتصنيف فترات المواسم
        const diffDays = (now - d) / (1000 * 60 * 60 * 24);
        return diffDays >= 0 && diffDays <= 90;
      }
      return true;
    };

    // حساب الإيرادات من المكوة المحصلة
    let pressIncome = 0;
    orders.forEach(o => {
      const isDelivered = o.status === 'تم التسليم للعميل ✅';
      const orderDate = o.dateReceived || todayStr;
      if (isDateInPeriod(orderDate)) {
        pressIncome += (o.paidAmount !== undefined ? Number(o.paidAmount) : (isDelivered ? (Number(o.totalCost) || 0) : (Number(o.deposit) || 0)));
      }
    });

    // حساب مبيعات الملابس (صافي بعد الخصم وطرح المرتجعات)
    const salesReturns = (window.DB && window.DB.data && window.DB.data.salesReturns) || [];
    let salesIncome = 0;
    sales.forEach(s => {
      if (isDateInPeriod(s.date)) {
        let saleNet = Number(s.total) || 0;
        if (!s.returnedQty || Number(s.returnedQty) === 0) {
          const retRefund = salesReturns
            .filter(sr => sr.saleId === s.id)
            .reduce((sum, sr) => sum + (Number(sr.refundAmount) || 0), 0);
          saleNet = Math.max(0, saleNet - retRefund);
        }
        salesIncome += saleNet;
      }
    });

    const totalIncome = pressIncome + salesIncome;

    // حساب تكلفة البضاعة المباعة (COGS) بدقة لمبيعات الفترة بعد استبعاد المرتجعات
    let cogsTotal = 0;
    const inventory = (window.DB && window.DB.data && window.DB.data.inventory) || [];
    sales.forEach(s => {
      if (isDateInPeriod(s.date)) {
        const sReturns = salesReturns.filter(sr => sr.saleId === s.id);
        if (s.items && Array.isArray(s.items) && s.items.length > 0) {
          s.items.forEach(it => {
            let itCost = Number(it.costPrice);
            if (!itCost) {
              const invIt = inventory.find(i => i.id === it.inventoryItemId || i.name === it.name);
              itCost = invIt && invIt.costPrice ? Number(invIt.costPrice) : 0;
            }
            const itName = it.name || it.itemName;
            const retQtyFromList = sReturns
              .filter(sr => (sr.inventoryItemId && sr.inventoryItemId === it.inventoryItemId) || sr.itemName === itName)
              .reduce((sum, sr) => sum + (Number(sr.qty) || 0), 0);
            const totalRetQty = Math.max(Number(it.returnedQty) || 0, retQtyFromList);
            const netQty = Math.max(0, (Number(it.qty) || 1) - totalRetQty);
            cogsTotal += itCost * netQty;
          });
        } else {
          const invIt = inventory.find(i => i.name === s.itemName || i.id === s.inventoryItemId);
          let itCost = invIt && invIt.costPrice ? Number(invIt.costPrice) : (Number(s.costPrice) || 0);
          const retQtyFromList = sReturns.reduce((sum, sr) => sum + (Number(sr.qty) || 0), 0);
          const totalRetQty = Math.max(Number(s.returnedQty) || 0, retQtyFromList);
          const netQty = Math.max(0, (Number(s.qty) || 1) - totalRetQty);
          cogsTotal += itCost * netQty;
        }
      }
    });

    // حساب المشتريات (كأصل للمخزون والتدفق النقدي)
    let purchasesTotal = 0;
    purchases.forEach(p => {
      if (isDateInPeriod(p.date)) purchasesTotal += (Number(p.total) || 0);
    });

    // حساب مصاريف المحل والمنزل
    let shopExpenses = 0;
    let homeExpenses = 0;
    expenses.forEach(e => {
      if (isDateInPeriod(e.date)) {
        const amt = Number(e.amount) || 0;
        if (e.type === 'home') homeExpenses += amt;
        else shopExpenses += amt;
      }
    });

    // حساب أجور ومرتبات العمال (الأجور فقط؛ استبعاد السلف وتسديد السلف لأن السلفة أصل مسترد وليست مصروفاً)
    let salariesTotal = 0;
    salaries.forEach(w => {
      if (isDateInPeriod(w.date)) {
        const type = String(w.type || '').trim();
        if (type.includes('سلفة') || type.includes('سلف')) {
          return;
        }
        salariesTotal += Number(w.amount) || 0;
      }
    });
    salariesTotal = Math.max(0, salariesTotal);

    // 1. مجمل الربح التجاري
    const grossProfit = totalIncome - cogsTotal;

    // 2. مصاريف التشغيل الحقيقية (المصاريف + المرتبات)
    const operatingExpenses = shopExpenses + salariesTotal;

    // 3. صافي ربح النشاط التجاري الحقيقي المحاسبي
    const operatingProfit = grossProfit - operatingExpenses;

    // 4. صافي الفائض بعد مسحوبات ومصاريف البيت
    const netProfit = operatingProfit - homeExpenses;
    const profitMargin = totalIncome > 0 ? Math.round((operatingProfit / totalIncome) * 100) : 0;

    // 5. التدفق النقدي الشامل للدرج
    const cashOutflow = purchasesTotal + shopExpenses + salariesTotal + homeExpenses;
    const netCashFlow = totalIncome - cashOutflow;

    // 6. تفصيل ومقارنة نشاط المكواة والتفصيل مع فواتير المحل والمستلزمات
    let expElectricity = 0; // كهرباء وغاز مكواة البخار
    let expWater = 0;       // مياه ومرافق المحل
    let expRent = 0;        // إيجار المحل
    let expSupplies = 0;    // مستلزمات تشغيل وتفصيل (شماعات، رول أكياس، سوست، خيوط)
    let expMaintenance = 0; // صيانة مكواة ومكبس
    let expOtherShop = 0;   // باقي مصاريف المحل ونثريات

    expenses.forEach(e => {
      if (isDateInPeriod(e.date) && e.type !== 'home') {
        const amt = Number(e.amount) || 0;
        const text = `${e.category || ''} ${e.notes || ''}`.toLowerCase();
        if (text.includes('كهرباء') || text.includes('غاز') || text.includes('بخار')) {
          expElectricity += amt;
        } else if (text.includes('مياه') || text.includes('ميه') || text.includes('مرافق')) {
          expWater += amt;
        } else if (text.includes('إيجار') || text.includes('ايجار')) {
          expRent += amt;
        } else if (text.includes('مستلزم') || text.includes('شماع') || text.includes('تغليف') || text.includes('كيس') || text.includes('أكياس') || text.includes('سوست') || text.includes('خيوط') || text.includes('زرار') || text.includes('نشا')) {
          expSupplies += amt;
        } else if (text.includes('صيانة') || text.includes('مكبس') || text.includes('قطع غيار')) {
          expMaintenance += amt;
        } else {
          expOtherShop += amt;
        }
      }
    });

    purchases.forEach(p => {
      if (isDateInPeriod(p.date)) {
        const pText = `${p.itemName || ''} ${p.notes || ''} ${p.supplierName || ''}`.toLowerCase();
        if (pText.includes('شماع') || pText.includes('تغليف') || pText.includes('سوست') || pText.includes('خيوط') || pText.includes('مستلزم') || pText.includes('أكياس') || pText.includes('بلاستيك') || pText.includes('بخار')) {
          expSupplies += (Number(p.total) || 0);
        }
      }
    });

    let pressOrdersCount = 0;
    orders.forEach(o => {
      if (isDateInPeriod(o.dateReceived || todayStr)) {
        pressOrdersCount++;
      }
    });

    const totalPressOverhead = expElectricity + expWater + expRent + expSupplies + expMaintenance + expOtherShop;
    const pressCoverageRatio = totalPressOverhead > 0 ? Math.round((pressIncome / totalPressOverhead) * 100) : (pressIncome > 0 ? 100 : 0);
    const pressNetSurplus = pressIncome - totalPressOverhead;

    return {
      period,
      pressIncome,
      salesIncome,
      totalIncome,
      cogs: cogsTotal,
      grossProfit,
      purchases: purchasesTotal,
      shopExpenses,
      salaries: salariesTotal,
      operatingExpenses,
      operatingOutflow: operatingExpenses,
      operatingProfit,
      homeExpenses,
      totalOutflow: operatingExpenses + homeExpenses,
      netProfit,
      profitMargin,
      cashOutflow,
      netCashFlow,
      expElectricity,
      expWater,
      expRent,
      expSupplies,
      expMaintenance,
      expOtherShop,
      totalPressOverhead,
      pressCoverageRatio,
      pressNetSurplus,
      pressOrdersCount
    };
  },

  renderReportsTab() {
    const period = this.currentProfitPeriod || 'daily';
    const data = this.calculateProfitsForPeriod(period);
    const curr = window.DB.data.settings.currency || 'ج.م';

    // تحديث عناوين وكروت الإحصاءات
    const titlesMap = {
      'daily': 'اليوم (يومي)',
      'weekly': 'آخر 7 أيام (أسبوعي)',
      'monthly': 'الشهر الحالي (شهري)',
      'semi-annual': 'آخر 6 أشهر (نصف سنوي)',
      'annual': 'العام الحالي (سنوي)',
      'seasonal': 'موسم العيد وزحمة المحل (90 يوماً)'
    };

    if (window.ERP && window.ERP.populateReportsItemSelector) {
      window.ERP.populateReportsItemSelector('reports-item-selector');
    }
    const titleEl = document.getElementById('rep-period-title');
    if (titleEl) titleEl.textContent = `تحليل أرباح: ${titlesMap[period] || period}`;

    const marginEl = document.getElementById('rep-profit-margin-badge');
    if (marginEl) marginEl.textContent = `${data.profitMargin}%`;

    const incomeEl = document.getElementById('rep-kpi-total-income');
    if (incomeEl) incomeEl.textContent = `${data.totalIncome.toLocaleString()} ${curr}`;

    const pressEl = document.getElementById('rep-kpi-press-income');
    if (pressEl) pressEl.textContent = `${data.pressIncome.toLocaleString()}`;

    const salesEl = document.getElementById('rep-kpi-sales-income');
    if (salesEl) salesEl.textContent = `${data.salesIncome.toLocaleString()}`;

    const outflowEl = document.getElementById('rep-kpi-op-outflow');
    if (outflowEl) outflowEl.textContent = `${data.operatingOutflow.toLocaleString()} ${curr}`;

    const purEl = document.getElementById('rep-kpi-purchases');
    if (purEl) purEl.textContent = `${data.purchases.toLocaleString()}`;

    const salEl = document.getElementById('rep-kpi-salaries');
    if (salEl) salEl.textContent = `${data.salaries.toLocaleString()}`;

    const opProfEl = document.getElementById('rep-kpi-op-profit');
    if (opProfEl) opProfEl.textContent = `${data.operatingProfit.toLocaleString()} ${curr}`;

    const netProfEl = document.getElementById('rep-kpi-net-profit');
    if (netProfEl) netProfEl.textContent = `${data.netProfit.toLocaleString()} ${curr}`;

    const homeExpEl = document.getElementById('rep-kpi-home-exp');
    if (homeExpEl) homeExpEl.textContent = `${data.homeExpenses.toLocaleString()} ${curr}`;

    const opFormulaEl = document.getElementById('rep-kpi-op-profit-formula');
    if (opFormulaEl) {
      opFormulaEl.textContent = `المعادلة: دخل (${data.totalIncome.toLocaleString()}) − تكلفة مباع (${(data.cogs || 0).toLocaleString()}) − مصاريف (${data.operatingExpenses.toLocaleString()})`;
    }

    const netFormulaEl = document.getElementById('rep-kpi-net-profit-formula');
    if (netFormulaEl) {
      netFormulaEl.textContent = `المعادلة: ربح المحل (${data.operatingProfit.toLocaleString()}) − مصاريف البيت (${data.homeExpenses.toLocaleString()})`;
    }

    // تحديث كروت مقارنة المكواة والتفصيل بمصاريف المحل والمستلزمات
    const pressIncomeEl = document.getElementById('rep-press-income-val');
    if (pressIncomeEl) pressIncomeEl.textContent = `${data.pressIncome.toLocaleString()} ${curr}`;

    const pressCountEl = document.getElementById('rep-press-orders-count');
    if (pressCountEl) pressCountEl.textContent = `${data.pressOrdersCount} طلب`;

    const pressOverheadEl = document.getElementById('rep-press-total-overhead');
    if (pressOverheadEl) pressOverheadEl.textContent = `${data.totalPressOverhead.toLocaleString()} ${curr}`;

    const pressElecEl = document.getElementById('rep-press-electricity');
    if (pressElecEl) pressElecEl.textContent = `${data.expElectricity.toLocaleString()} ${curr}`;

    const pressWaterEl = document.getElementById('rep-press-water');
    if (pressWaterEl) pressWaterEl.textContent = `${data.expWater.toLocaleString()} ${curr}`;

    const pressRentEl = document.getElementById('rep-press-rent');
    if (pressRentEl) pressRentEl.textContent = `${data.expRent.toLocaleString()} ${curr}`;

    const pressSuppliesEl = document.getElementById('rep-press-supplies');
    if (pressSuppliesEl) pressSuppliesEl.textContent = `${data.expSupplies.toLocaleString()} ${curr}`;

    const pressMaintEl = document.getElementById('rep-press-maint');
    if (pressMaintEl) pressMaintEl.textContent = `${(data.expMaintenance + data.expOtherShop).toLocaleString()} ${curr}`;

    const coverageRatioEl = document.getElementById('rep-press-coverage-ratio');
    if (coverageRatioEl) {
      coverageRatioEl.textContent = `${data.pressCoverageRatio}%`;
      coverageRatioEl.className = data.pressCoverageRatio >= 100
        ? 'font-black text-xl text-emerald-400 bg-emerald-950/80 px-2.5 py-0.5 rounded-xl border border-emerald-700/60 inline-block'
        : (data.pressCoverageRatio >= 70 ? 'font-black text-xl text-amber-400 bg-amber-950/80 px-2.5 py-0.5 rounded-xl border border-amber-700/60 inline-block'
        : 'font-black text-xl text-rose-400 bg-rose-950/80 px-2.5 py-0.5 rounded-xl border border-rose-700/60 inline-block');
    }

    const coverageBarEl = document.getElementById('rep-press-coverage-bar');
    if (coverageBarEl) {
      const barPct = Math.min(100, Math.max(0, data.pressCoverageRatio));
      coverageBarEl.style.width = `${barPct}%`;
      if (data.pressCoverageRatio >= 100) {
        coverageBarEl.className = 'h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-700';
      } else if (data.pressCoverageRatio >= 70) {
        coverageBarEl.className = 'h-full rounded-full bg-gradient-to-r from-amber-500 to-amber-400 transition-all duration-700';
      } else {
        coverageBarEl.className = 'h-full rounded-full bg-gradient-to-r from-rose-500 to-rose-400 transition-all duration-700';
      }
    }

    const coverageStatusEl = document.getElementById('rep-press-coverage-status');
    if (coverageStatusEl) {
      if (data.totalPressOverhead === 0 && data.pressIncome === 0) {
        coverageStatusEl.textContent = 'لا توجد عمليات مسجلة في هذه الفترة';
        coverageStatusEl.className = 'text-slate-400 font-bold';
      } else if (data.pressCoverageRatio >= 100) {
        coverageStatusEl.textContent = `مغطاة بالكامل بنسبة ${data.pressCoverageRatio}% مع تحقيق فائض صافي ممتاز 🟢`;
        coverageStatusEl.className = 'text-emerald-400 font-black';
      } else {
        coverageStatusEl.textContent = `تغطية جزئية بنسبة ${data.pressCoverageRatio}% (متبقي ${Math.abs(data.pressNetSurplus).toLocaleString()} ${curr} لتغطية كامل الفواتير) ⚠️`;
        coverageStatusEl.className = 'text-amber-400 font-black';
      }
    }

    const pressSurplusEl = document.getElementById('rep-press-surplus');
    const pressSurplusStatusEl = document.getElementById('rep-press-surplus-status');
    const pressSurplusDescEl = document.getElementById('rep-press-surplus-desc');
    if (pressSurplusEl) {
      pressSurplusEl.textContent = `${data.pressNetSurplus.toLocaleString()} ${curr}`;
      if (data.pressNetSurplus >= 0) {
        pressSurplusEl.className = 'text-2xl font-black font-mono text-emerald-300';
        if (pressSurplusStatusEl) {
          pressSurplusStatusEl.textContent = 'فائض أرباح ✅';
          pressSurplusStatusEl.className = 'text-[10px] bg-emerald-900/80 px-2 py-0.5 rounded-lg border border-emerald-700 font-bold text-emerald-300';
        }
        if (pressSurplusDescEl) {
          pressSurplusDescEl.textContent = `دخل المكواة والتفصيل كفى وسدد كل فواتير الكهرباء، المياه، الإيجار، والمستلزمات، وفاض لجيبك (+${data.pressNetSurplus.toLocaleString()} ${curr}) صافي ربح.`;
        }
      } else {
        pressSurplusEl.className = 'text-2xl font-black font-mono text-rose-300';
        if (pressSurplusStatusEl) {
          pressSurplusStatusEl.textContent = 'عجز في التغطية ⚠️';
          pressSurplusStatusEl.className = 'text-[10px] bg-rose-900/80 px-2 py-0.5 rounded-lg border border-rose-700 font-bold text-rose-300';
        }
        if (pressSurplusDescEl) {
          pressSurplusDescEl.textContent = `إجمالي فواتير المحل والمستلزمات تجاوزت دخل المكواة والتفصيل لهذه الفترة بمقدار (${Math.abs(data.pressNetSurplus).toLocaleString()} ${curr}).`;
        }
      }
    }

    this.renderProfitCharts(data);
    this.renderProfitBreakdownTable();
    this.renderMasterLedger();
  },

  renderProfitCharts(periodData) {
    if (typeof Chart === 'undefined') return;

    // 1. مسار الإيرادات والتكاليف والأرباح
    const ctxTrends = document.getElementById('chart-profit-trends');
    if (ctxTrends) {
      if (this._profitCharts.trends) this._profitCharts.trends.destroy();

      const labels = ['مكوة وتصليح', 'مبيعات ملابس', 'إجمالي الدخل', 'مشتريات وبضاعة', 'مصاريف المحل', 'أجور العمال', 'صافي ربح المحل'];
      const values = [
        periodData.pressIncome,
        periodData.salesIncome,
        periodData.totalIncome,
        periodData.purchases,
        periodData.shopExpenses,
        periodData.salaries,
        periodData.operatingProfit
      ];
      const bgColors = [
        'rgba(2, 132, 199, 0.85)',
        'rgba(79, 70, 229, 0.85)',
        'rgba(16, 185, 129, 0.85)',
        'rgba(245, 158, 11, 0.85)',
        'rgba(239, 68, 68, 0.85)',
        'rgba(168, 85, 247, 0.85)',
        'rgba(3, 105, 161, 0.95)'
      ];

      this._profitCharts.trends = new Chart(ctxTrends, {
        type: 'bar',
        data: {
          labels,
          datasets: [{
            label: 'المبلغ بالجنيه المصري',
            data: values,
            backgroundColor: bgColors,
            borderRadius: 8
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false }
          },
          scales: {
            y: { beginAtZero: true }
          }
        }
      });
    }

    // 2. توزيع مصادر الدخل
    const ctxSources = document.getElementById('chart-income-sources');
    if (ctxSources) {
      if (this._profitCharts.sources) this._profitCharts.sources.destroy();

      const incPress = Math.max(0, periodData.pressIncome);
      const incSales = Math.max(0, periodData.salesIncome);

      this._profitCharts.sources = new Chart(ctxSources, {
        type: 'doughnut',
        data: {
          labels: ['مكوة وتصليح', 'مبيعات ملابس'],
          datasets: [{
            data: [incPress || 1, incSales || 1],
            backgroundColor: ['#0284c7', '#4f46e5'],
            borderWidth: 2
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 10 } } }
          }
        }
      });
    }

    // 3. قنوات التحصيل (الدرج vs فودافون vs إنستا)
    const ctxChannels = document.getElementById('chart-cash-channels');
    if (ctxChannels) {
      if (this._profitCharts.channels) this._profitCharts.channels.destroy();

      const tr = window.DB.data.treasury || {};
      const cash = Number(tr.cashBalance) || 0;
      const vdf = Number(tr.vodafoneCash) || 0;
      const insta = (tr.instaPay !== undefined && tr.instaPay !== null) ? (Number(tr.instaPay) || 0) : 0;

      this._profitCharts.channels = new Chart(ctxChannels, {
        type: 'doughnut',
        data: {
          labels: ['الدرج', 'فودافون كاش', 'إنستاباي'],
          datasets: [{
            data: [cash || 1, vdf || 1, insta || 1],
            backgroundColor: ['#10b981', '#e11d48', '#6366f1'],
            borderWidth: 2
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 10 } } }
          }
        }
      });
    }
  },

  renderProfitBreakdownTable() {
    const tbody = document.getElementById('profit-breakdown-tbody');
    if (!tbody) return;

    const periods = [
      { key: 'daily', name: 'اليوم (يومي)' },
      { key: 'weekly', name: 'الأسبوع الأخير (7 أيام)' },
      { key: 'monthly', name: 'الشهر الحالي' },
      { key: 'semi-annual', name: 'النصف سنوي (6 أشهر)' },
      { key: 'annual', name: 'السنة المالية كاملة' },
      { key: 'seasonal', name: 'موسم زحمة العيد (90 يوماً)' }
    ];

    const curr = window.DB.data.settings.currency || 'ج.م';

    tbody.innerHTML = periods.map(p => {
      const d = this.calculateProfitsForPeriod(p.key);
      const isSelected = (this.currentProfitPeriod || 'daily') === p.key;

      return `
        <tr class="hover:bg-slate-50 transition ${isSelected ? 'bg-blue-50/60 font-black' : ''}">
          <td class="py-3 text-slate-800">${p.name} ${isSelected ? '📍' : ''}</td>
          <td class="py-3 font-mono text-sky-700">${d.pressIncome.toLocaleString()}</td>
          <td class="py-3 font-mono text-indigo-700">${d.salesIncome.toLocaleString()}</td>
          <td class="py-3 font-mono text-slate-900">${d.totalIncome.toLocaleString()} ${curr}</td>
          <td class="py-3 font-mono text-amber-700">${d.purchases.toLocaleString()}</td>
          <td class="py-3 font-mono text-rose-600">${d.shopExpenses.toLocaleString()}</td>
          <td class="py-3 font-mono text-purple-700">${d.salaries.toLocaleString()}</td>
          <td class="py-3 font-mono text-blue-700 font-black">${d.operatingProfit.toLocaleString()}</td>
          <td class="py-3 font-mono text-amber-800">${d.homeExpenses.toLocaleString()}</td>
          <td class="py-3 font-mono ${d.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'} font-black">${d.netProfit.toLocaleString()} ${curr}</td>
          <td class="py-3 font-mono"><span class="px-2 py-0.5 rounded ${d.profitMargin >= 30 ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'}">${d.profitMargin}%</span></td>
        </tr>
      `;
    }).join('');
  },

  filterMasterLedger(query) {
    this.masterLedgerQuery = (query || '').toLowerCase().trim();
    this.renderMasterLedger();
  },

  renderMasterLedger() {
    const tbody = document.getElementById('master-ledger-tbody');
    const badge = document.getElementById('ledger-count-badge');
    if (!tbody) return;

    const curr = window.DB.data.settings.currency || 'ج.م';
    const treasuryLabels = {
      cashBalance: 'درج كاش المحل',
      vodafoneCash: 'فودافون كاش',
      instaPay: '⚡ إنستاباي / البنك',
      bankBalance: '⚡ إنستاباي / البنك',
      inPocket: '👖 في جيبي (المعلم)',
      atHome: '🏠 في البيت',
      otherPlace: '📦 مكان آخر / عهدة',
      'كاش': 'درج كاش المحل',
      'الدرج': 'درج كاش المحل',
      'نقدي': 'درج كاش المحل'
    };
    const getTreasuryLabel = t => treasuryLabels[t] || t || 'الدرج كاش';

    const entries = [];

    // 1. طلبات المكواة والتفصيل
    (window.DB.data.orders || []).forEach(o => {
      const paid = Number(o.paid || 0);
      const itemsText = Array.isArray(o.items) ? o.items.map(it => it.name + (it.qty > 1 ? ` × ${it.qty}` : '')).join('، ') : (o.itemName || 'خدمات ملابس');
      entries.push({
        id: o.id,
        date: (o.createdAt || o.deliveryDate || o.date || '').slice(0, 10),
        time: o.time || (o.createdAt ? o.createdAt.slice(11, 16) : ''),
        type: 'طلب مكواة وتفصيل',
        typeBadge: '<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200 inline-flex items-center gap-1"><i class="fa-solid fa-shirt text-indigo-600"></i> مكواة وتفصيل</span>',
        details: `طلب #${o.id} - عميل: ${o.clientName || 'عميل نقدي'} (${itemsText})`,
        inAmount: paid,
        outAmount: 0,
        treasury: getTreasuryLabel(o.payMethod),
        effect: `إجمالي: ${Number(o.total || 0).toLocaleString()} ${curr} ${Number(o.remaining || 0) > 0 ? `| آجل: ${Number(o.remaining || 0).toLocaleString()} ${curr}` : '| خالص ✅'}`
      });
    });

    // 2. مبيعات الملابس الجاهزة
    (window.DB.data.sales || []).forEach(s => {
      entries.push({
        id: s.id,
        date: s.date || '',
        time: s.time || '',
        type: 'مبيعات تجزئة',
        typeBadge: '<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-sky-100 text-sky-800 border border-sky-200 inline-flex items-center gap-1"><i class="fa-solid fa-cash-register text-sky-600"></i> مبيعات تجزئة</span>',
        details: `فاتورة #${s.id} - ${s.itemName} (كمية: ${s.qty})`,
        inAmount: Number(s.total || 0),
        outAmount: 0,
        treasury: getTreasuryLabel(s.payMethod),
        effect: 'إيراد مبيعات ملابس'
      });
    });

    // 3. مرتجعات المبيعات للعملاء
    (window.DB.data.salesReturns || []).forEach(sr => {
      entries.push({
        id: sr.id,
        date: sr.date || '',
        time: sr.time || '',
        type: 'مرتجع مبيعات',
        typeBadge: '<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200 inline-flex items-center gap-1"><i class="fa-solid fa-rotate-left text-rose-600"></i> مرتجع مبيعات</span>',
        details: `مرتجع بيع #${sr.saleId || '-'} - ${sr.itemName || ''} (كمية: ${sr.qty || 1}) - سبب: ${sr.reason || 'بدون سبب'}`,
        inAmount: 0,
        outAmount: Number(sr.refundAmount || 0),
        treasury: getTreasuryLabel(sr.refundMethod),
        effect: 'رد نقدية للعميل واسترجاع بضاعة'
      });
    });

    // 4. مشتريات البضاعة والمستلزمات
    (window.DB.data.purchases || []).forEach(p => {
      const isCredit = p.paymentType === 'آجل';
      const paid = Number(p.paid || (!isCredit ? p.total : 0));
      entries.push({
        id: p.id,
        date: p.date || '',
        time: p.time || '',
        type: 'مشتريات بضاعة',
        typeBadge: '<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-200 inline-flex items-center gap-1"><i class="fa-solid fa-boxes-packing text-amber-600"></i> مشتريات بضاعة</span>',
        details: `فاتورة شراء #${p.id} - مورد: ${p.supplierName || 'عام'} - ${p.itemName} (كمية: ${p.qty})`,
        inAmount: 0,
        outAmount: paid,
        treasury: isCredit ? 'حساب المورد (آجل)' : getTreasuryLabel(p.payMethod),
        effect: `إجمالي: ${Number(p.total || 0).toLocaleString()} ${curr} | مسدد: ${paid.toLocaleString()} ${curr}`
      });
    });

    // 5. مرتجعات المشتريات للموردين
    (window.DB.data.purchaseReturns || []).forEach(pr => {
      entries.push({
        id: pr.id,
        date: pr.date || '',
        time: pr.time || '',
        type: 'مرتجع مشتريات',
        typeBadge: '<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 inline-flex items-center gap-1"><i class="fa-solid fa-truck-ramp-box text-emerald-600"></i> مرتجع مشتريات</span>',
        details: `مرتجع شراء #${pr.purchaseId || '-'} - مورد: ${pr.supplierName || ''} - صنف: ${pr.itemName} (كمية: ${pr.qty}) - سبب: ${pr.reason || '-'}`,
        inAmount: Number(pr.refundAmount || 0),
        outAmount: 0,
        treasury: getTreasuryLabel(pr.refundDest),
        effect: 'استرداد قيمة بضاعة من المورد'
      });
    });

    // 6. دفعات وسداد الموردين
    (window.DB.data.supplierPayments || []).forEach(sp => {
      entries.push({
        id: sp.id,
        date: sp.date || '',
        time: sp.time || '',
        type: 'سداد دفعة مورد',
        typeBadge: '<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-violet-100 text-violet-800 border border-violet-200 inline-flex items-center gap-1"><i class="fa-solid fa-hand-holding-dollar text-violet-600"></i> سداد مورد</span>',
        details: `سند دفع للمورد: ${sp.supplierName} - ملاحظات: ${sp.notes || 'سداد آجل'}`,
        inAmount: 0,
        outAmount: Number(sp.amount || 0),
        treasury: getTreasuryLabel(sp.method),
        effect: 'تخفيض دين المورد وسحب من الخزينة'
      });
    });

    // 7. المصروفات التشغيلية والشخصية
    (window.DB.data.expenses || []).forEach(e => {
      const isHome = e.category === 'منزل';
      entries.push({
        id: e.id,
        date: e.date || '',
        time: e.time || '',
        type: isHome ? 'مصروف شخصي/بيت' : 'مصروف محل/تشغيل',
        typeBadge: isHome
          ? '<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-orange-100 text-orange-800 border border-orange-200 inline-flex items-center gap-1"><i class="fa-solid fa-house-chimney text-orange-600"></i> مصروف بيت</span>'
          : '<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200 inline-flex items-center gap-1"><i class="fa-solid fa-receipt text-rose-600"></i> مصروف محل</span>',
        details: `${e.item || e.category} - ${e.notes || ''}`,
        inAmount: 0,
        outAmount: Number(e.amount || 0),
        treasury: getTreasuryLabel(e.payMethod),
        effect: isHome ? 'خصم من أرباح المعلم الشخصية' : 'خصم من أرباح وإيراد المحل'
      });
    });

    // 8. الرواتب، السلف، وتسديد السلف
    (window.DB.data.salaries || []).forEach(sal => {
      const isRepay = sal.type === 'تسديد سلفة';
      const isLoan = sal.type === 'سلفة';
      const amt = Number(sal.amount || 0);
      entries.push({
        id: sal.id,
        date: sal.date || '',
        time: sal.time || '',
        type: sal.type || 'راتب',
        typeBadge: isRepay
          ? '<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-teal-100 text-teal-800 border border-teal-200 inline-flex items-center gap-1"><i class="fa-solid fa-arrow-down-long text-teal-600"></i> تسديد سلفة</span>'
          : isLoan
          ? '<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-100 text-purple-800 border border-purple-200 inline-flex items-center gap-1"><i class="fa-solid fa-hand-holding-hand text-purple-600"></i> سلفة عامل</span>'
          : '<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-fuchsia-100 text-fuchsia-800 border border-fuchsia-200 inline-flex items-center gap-1"><i class="fa-solid fa-money-check-dollar text-fuchsia-600"></i> راتب/يومية</span>',
        details: `عامل: ${sal.employeeName || 'عامل'} - ${sal.notes || sal.type || 'أجر'}`,
        inAmount: isRepay ? amt : 0,
        outAmount: !isRepay ? amt : 0,
        treasury: getTreasuryLabel(sal.treasury),
        effect: isRepay
          ? 'رد نقدية للخزينة وإنقاص سلفة العامل'
          : isLoan
          ? 'صرف نقدية وزيادة سلفة العامل'
          : 'أجور تشغيلية تخصم من أرباح المحل'
      });
    });

    // 9. مسحوبات الشركاء
    (window.DB.data.partnerWithdrawals || []).forEach(pw => {
      entries.push({
        id: pw.id,
        date: pw.date || '',
        time: pw.time || '',
        type: 'مسحوبات أرباح شريك',
        typeBadge: '<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-pink-100 text-pink-800 border border-pink-200 inline-flex items-center gap-1"><i class="fa-solid fa-handshake text-pink-600"></i> سحب شريك</span>',
        details: `الشريك: ${pw.partnerName || 'المعلم'} - ${pw.notes || 'سحب أرباح'}`,
        inAmount: 0,
        outAmount: Number(pw.amount || 0),
        treasury: getTreasuryLabel(pw.source),
        effect: 'سحب نقدي من حصة الأرباح'
      });
    });

    // 10. التحويلات الداخلية بين الخزائن
    const listA = (window.DB.data.treasury && window.DB.data.treasury.treasuryTransfers) || [];
    const listB = window.DB.data.treasuryTransfers || [];
    const seenTransferIds = new Set();
    [...listA, ...listB].forEach(tr => {
      if (!tr) return;
      if (tr.id && seenTransferIds.has(tr.id)) return;
      if (tr.id) seenTransferIds.add(tr.id);

      const amt = Number(tr.amount || 0);
      entries.push({
        id: tr.id,
        date: tr.date || '',
        time: tr.time || '',
        type: 'تحويل بين الخزائن',
        typeBadge: '<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-800 border border-slate-300 inline-flex items-center gap-1"><i class="fa-solid fa-money-bill-transfer text-slate-600"></i> تحويل داخلي</span>',
        details: `تحويل من [${getTreasuryLabel(tr.from)}] إلى [${getTreasuryLabel(tr.to)}] - ${tr.notes || 'نقل مالي'}`,
        inAmount: amt,
        outAmount: amt,
        treasury: `${getTreasuryLabel(tr.from)} ➔ ${getTreasuryLabel(tr.to)}`,
        effect: 'تحويل بين الخزن بدون تغيير صافي رأس المال'
      });
    });

    // الترتيب التنازلي الزمني
    entries.sort((a, b) => {
      const dtA = (a.date || '') + ' ' + (a.time || '');
      const dtB = (b.date || '') + ' ' + (b.time || '');
      return dtB.localeCompare(dtA);
    });

    // التصفية بالبحث
    let filtered = entries;
    if (this.masterLedgerQuery) {
      const q = this.masterLedgerQuery;
      filtered = entries.filter(e => 
        (e.details && e.details.toLowerCase().includes(q)) ||
        (e.type && e.type.toLowerCase().includes(q)) ||
        (e.treasury && e.treasury.toLowerCase().includes(q)) ||
        (e.effect && e.effect.toLowerCase().includes(q)) ||
        (e.date && e.date.includes(q)) ||
        (e.id && String(e.id).toLowerCase().includes(q))
      );
    }

    if (badge) badge.textContent = `${filtered.length} حركة`;

    if (filtered.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" class="text-center py-8 text-slate-400 font-bold">لا توجد حركات مالية مطابقة للبحث</td></tr>';
      return;
    }

    tbody.innerHTML = filtered.map((e, idx) => `
      <tr class="border-b border-slate-100 hover:bg-slate-50 text-xs">
        <td class="p-2 text-center font-mono text-slate-400 font-bold">${idx + 1}</td>
        <td class="p-2 font-mono text-slate-700 whitespace-nowrap">
          <div class="font-bold">${window.ERP && window.ERP.formatDateForDisplay ? window.ERP.formatDateForDisplay(e.date) : e.date}</div>
          ${e.time ? `<div class="text-[10px] text-slate-400 font-mono">${e.time}</div>` : ''}
        </td>
        <td class="p-2 whitespace-nowrap">${e.typeBadge}</td>
        <td class="p-2 font-bold text-slate-800 min-w-[200px]">${e.details}</td>
        <td class="p-2 text-center font-mono font-black ${e.inAmount > 0 ? 'text-emerald-600' : 'text-slate-300'}">
          ${e.inAmount > 0 ? `+${Number(e.inAmount).toLocaleString()} ${curr}` : '-'}
        </td>
        <td class="p-2 text-center font-mono font-black ${e.outAmount > 0 ? 'text-rose-600' : 'text-slate-300'}">
          ${e.outAmount > 0 ? `-${Number(e.outAmount).toLocaleString()} ${curr}` : '-'}
        </td>
        <td class="p-2 text-center font-bold text-slate-700 whitespace-nowrap">${e.treasury}</td>
        <td class="p-2 text-slate-600 text-[11px]">${e.effect}</td>
      </tr>
    `).join('');
  },

  printProfitReport() {
    const period = this.currentProfitPeriod || 'daily';
    const d = this.calculateProfitsForPeriod(period);
    const s = window.DB.data.settings;
    const curr = s.currency || 'ج.م';

    const html = `
      <div class="print-page" style="padding:20px; font-family:'Cairo', sans-serif; direction:rtl; text-align:right;">
        <div style="border-bottom:2px solid #0284c7; padding-bottom:10px; margin-bottom:15px; display:flex; justify-content:space-between; align-items:center;">
          <div>
            <h1 style="margin:0; font-size:18pt; color:#0369a1;">${s.companyName}</h1>
            <p style="margin:2px 0; font-size:10pt; color:#475569;">تقرير الأرباح والتحليلات المالية (${period})</p>
          </div>
          <div style="text-align:left; font-size:9pt; color:#64748b;">
            <p style="margin:0;">تاريخ التقرير: <span dir="ltr">${window.ERP ? window.ERP.formatStandardDate() : new Date().toISOString().slice(0, 10)}</span></p>
          </div>
        </div>

        <table style="width:100%; border-collapse:collapse; font-size:10pt; margin-bottom:15px;">
          <tr style="background:#f8fafc; border:1px solid #cbd5e1;">
            <td style="padding:8px;"><strong>إجمالي دخل المكوة والتصليح:</strong></td>
            <td style="padding:8px; font-mono; font-weight:bold;">${d.pressIncome.toLocaleString()} ${curr}</td>
          </tr>
          <tr style="border:1px solid #cbd5e1;">
            <td style="padding:8px;"><strong>إجمالي مبيعات الملابس:</strong></td>
            <td style="padding:8px; font-mono; font-weight:bold;">${d.salesIncome.toLocaleString()} ${curr}</td>
          </tr>
          <tr style="background:#e0f2fe; border:1px solid #cbd5e1;">
            <td style="padding:8px;"><strong>إجمالي كل الإيرادات:</strong></td>
            <td style="padding:8px; font-mono; font-weight:black; color:#0369a1;">${d.totalIncome.toLocaleString()} ${curr}</td>
          </tr>
          <tr style="border:1px solid #cbd5e1;">
            <td style="padding:8px;"><strong>مشتريات البضاعة والمستلزمات:</strong></td>
            <td style="padding:8px; font-mono; font-weight:bold; color:#b45309;">${d.purchases.toLocaleString()} ${curr}</td>
          </tr>
          <tr style="background:#f8fafc; border:1px solid #cbd5e1;">
            <td style="padding:8px;"><strong>مصاريف المحل التشغيلية:</strong></td>
            <td style="padding:8px; font-mono; font-weight:bold; color:#e11d48;">${d.shopExpenses.toLocaleString()} ${curr}</td>
          </tr>
          <tr style="border:1px solid #cbd5e1;">
            <td style="padding:8px;"><strong>أجور ومرتبات ويوميات العمال:</strong></td>
            <td style="padding:8px; font-mono; font-weight:bold; color:#7e22ce;">${d.salaries.toLocaleString()} ${curr}</td>
          </tr>
          <tr style="background:#f0fdf4; border:2px solid #16a34a;">
            <td style="padding:10px; font-size:11pt;"><strong>صافي ربح نشاط المحل (قبل البيت):</strong></td>
            <td style="padding:10px; font-mono; font-size:12pt; font-weight:black; color:#15803d;">${d.operatingProfit.toLocaleString()} ${curr}</td>
          </tr>
          <tr style="background:#fffbeb; border:1px solid #f59e0b;">
            <td style="padding:8px;"><strong>مسحوبات ومصاريف المنزل:</strong></td>
            <td style="padding:8px; font-mono; font-weight:bold; color:#b45309;">${d.homeExpenses.toLocaleString()} ${curr}</td>
          </tr>
          <tr style="background:#1e293b; color:#fff; border:2px solid #0f172a;">
            <td style="padding:10px; font-size:11pt;"><strong>الفائض النقدي الفعلي النهائي:</strong></td>
            <td style="padding:10px; font-mono; font-size:12pt; font-weight:black; color:#34d399;">${d.netProfit.toLocaleString()} ${curr}</td>
          </tr>
        </table>

        <div style="text-align:center; margin-top:20px; font-size:9pt; color:#64748b;">
          محل الأرزاق بالله - نسأل الله البركة والرزق الحلال
        </div>
      </div>
    `;

    this.executePrint(html, `تقرير_أرباح_${period}`);
  },

  // ==============================================================
  // 8. تنفيذ أمر الطباعة المباشر
  // ==============================================================
  
  // ==============================================================
  // 5. طباعة استيكر تقفيل الوردية اليومية (END-OF-SHIFT Z-REPORT)
  // مقاس 5 × 2.5 سم على استيكرين أو استيكر مدمج حراري
  // ==============================================================
  printEndShiftReport() {
    const s = window.DB.data.settings;
    const summary = window.DB.getFinancialSummary();
    const curr = s.currency || 'ج.م';
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const timeStr = now.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });

    const tr = window.DB.data.treasury || {};
    const cash = Number(tr.cashBalance) || 0;
    const bank = (Number(tr.vodafoneCash) || 0) + (Number(tr.instaPay) || 0);

    const htmlContent = `
      <!-- استيكر 1: إجمالي حركة الوردية -->
      <div class="sticker-50x25" style="width: 50mm; height: 25mm; max-width: 50mm; max-height: 25mm; padding: 1.2mm 1.8mm; font-family: 'Cairo', 'Tajawal', sans-serif; direction: rtl; text-align: right; color: #000; background: #fff; box-sizing: border-box; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between;">
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1.2px solid #000; padding-bottom: 0.8px; line-height: 1;">
          <span style="font-size: 7.2pt; font-weight: 900;">تقرير تقفيل الوردية (Z)</span>
          <span style="font-size: 6.5pt; font-family: monospace;">${dateStr}</span>
        </div>

        <div style="font-size: 6.8pt; line-height: 1.25; margin: 0.5px 0;">
          <div style="display: flex; justify-content: space-between;">
            <span>دخل مكوة وتصليح:</span>
            <strong style="font-family: monospace;">${summary.totalServicesCollected}</strong>
          </div>
          <div style="display: flex; justify-content: space-between;">
            <span>مبيعات ملابس:</span>
            <strong style="font-family: monospace;">${summary.totalSales}</strong>
          </div>
          <div style="display: flex; justify-content: space-between;">
            <span>مصاريف محل سريعة:</span>
            <strong style="font-family: monospace; color: #b91c1c;">-${summary.shopExpenses}</strong>
          </div>
        </div>

        <div style="display: flex; justify-content: space-between; align-items: center; border-top: 1.2px solid #000; padding-top: 0.8px; font-size: 6.8pt; line-height: 1;">
          <span>صافي المحصل:</span>
          <span style="font-size: 8.5pt; font-weight: 900; font-family: monospace;">${summary.operatingProfit} ${curr}</span>
        </div>
      </div>

      <!-- استيكر 2: جرد نقدية الدرج والمحافظ لتسليم الوردية -->
      <div class="sticker-50x25" style="width: 50mm; height: 25mm; max-width: 50mm; max-height: 25mm; padding: 1.2mm 1.8mm; font-family: 'Cairo', 'Tajawal', sans-serif; direction: rtl; text-align: right; color: #000; background: #fff; box-sizing: border-box; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between;">
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1.2px solid #000; padding-bottom: 0.8px; line-height: 1;">
          <span style="font-size: 7pt; font-weight: 900;">جرد نقدية تسليم الشيفت</span>
          <span style="font-size: 6.5pt; font-family: monospace;">${timeStr}</span>
        </div>

        <div style="font-size: 6.8pt; line-height: 1.25; margin: 0.5px 0;">
          <div style="display: flex; justify-content: space-between;">
            <span>نقدية درج الكاش:</span>
            <strong style="font-family: monospace; font-size: 7.5pt;">${cash} ${curr}</strong>
          </div>
          <div style="display: flex; justify-content: space-between;">
            <span>فودافون كاش + إنستا:</span>
            <strong style="font-family: monospace; font-size: 7.5pt;">${bank} ${curr}</strong>
          </div>
          <div style="display: flex; justify-content: space-between;">
            <span>قطع معلقة للاستلام:</span>
            <strong style="font-family: monospace;">${summary.readyHangersCount} شماعة</strong>
          </div>
        </div>

        <div style="display: flex; justify-content: space-between; align-items: center; border-top: 1px dashed #000; padding-top: 0.8px; font-size: 6.2pt; line-height: 1;">
          <span>توقيع الكاشير المسلم: ......</span>
          <span>المستلم: ......</span>
        </div>
      </div>
    `;

    this.executePrint(htmlContent, `تقفيل_وردية_${dateStr}`);
  },

  executePrint(htmlString, docTitle, printMode = 'sticker') {
    let printContainer = document.getElementById('print-container');
    if (!printContainer) {
      printContainer = document.createElement('div');
      printContainer.id = 'print-container';
      document.body.appendChild(printContainer);
    }

    document.body.classList.remove('print-sticker', 'print-thermal', 'print-invoice');
    if (printMode === 'sticker') {
      document.body.classList.add('print-sticker');
    } else {
      document.body.classList.add('print-thermal');
    }

    printContainer.innerHTML = htmlString;
    const prevTitle = document.title;
    document.title = docTitle || 'طباعة_محل_الأرزاق_بالله';
    window.print();
    setTimeout(() => {
      document.title = prevTitle;
      document.body.classList.remove('print-sticker', 'print-thermal', 'print-invoice');
    }, 1200);
  },

  // ==============================================================
  // طباعة كشف وسجل المكوى والتفصيل المفلتر الشامل
  // ==============================================================
  printFilteredOrdersLog(orders, filterOptions = {}) {
    if (!orders || orders.length === 0) return;
    const s = window.DB.data.settings || {};
    const shopName = s.companyName || 'محل الأرزاق بالله';
    const curr = s.currency || 'ج.م';
    const now = new Date();
    const dateStr = now.toLocaleDateString('ar-EG');
    const timeStr = now.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });

    const totalCostSum = orders.reduce((sum, o) => sum + (Number(o.totalCost) || 0), 0);
    const totalPaidSum = orders.reduce((sum, o) => sum + (o.status === 'تم التسليم للعميل ✅' || o.status === 'تم التسليم' ? (Number(o.totalCost) || 0) : (Number(o.deposit) || Number(o.paidAmount) || 0)), 0);
    const totalRemSum = orders.reduce((sum, o) => sum + (o.status === 'تم التسليم للعميل ✅' || o.status === 'تم التسليم' ? 0 : (Number(o.remaining) || 0)), 0);

    const html = `
      <div style="font-family: Arial, Tahoma, sans-serif; direction: rtl; text-align: right; padding: 20px; color: #1e293b; line-height: 1.4;">
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0284c7; padding-bottom: 12px; margin-bottom: 15px;">
          <div>
            <h1 style="margin: 0; font-size: 20px; color: #0f172a; font-weight: 900;">${shopName}</h1>
            <p style="margin: 3px 0 0; font-size: 13px; color: #0284c7; font-weight: bold;">سجل المكوى والتفصيل المفلتر 🧺</p>
          </div>
          <div style="text-align: left; font-size: 11px; color: #64748b;">
            <div>تاريخ التقرير: <b>${dateStr} ${timeStr}</b></div>
            <div>إجمالي الطلبات المفلترة: <b>${orders.length} طلب</b></div>
          </div>
        </div>

        <table style="width: 100%; border-collapse: collapse; font-size: 11px; margin-bottom: 15px;">
          <thead>
            <tr style="background: #f1f5f9; color: #334155; border-bottom: 2px solid #cbd5e1;">
              <th style="padding: 6px; border: 1px solid #cbd5e1; text-align: center;">تيكت</th>
              <th style="padding: 6px; border: 1px solid #cbd5e1; text-align: center;">شماعة</th>
              <th style="padding: 6px; border: 1px solid #cbd5e1;">اسم العميل</th>
              <th style="padding: 6px; border: 1px solid #cbd5e1;">الهاتف</th>
              <th style="padding: 6px; border: 1px solid #cbd5e1;">القطع والخدمات</th>
              <th style="padding: 6px; border: 1px solid #cbd5e1; text-align: center;">الاستلام</th>
              <th style="padding: 6px; border: 1px solid #cbd5e1; text-align: center;">التسليم</th>
              <th style="padding: 6px; border: 1px solid #cbd5e1; text-align: center;">الإجمالي</th>
              <th style="padding: 6px; border: 1px solid #cbd5e1; text-align: center;">المدفوع</th>
              <th style="padding: 6px; border: 1px solid #cbd5e1; text-align: center;">المتبقي</th>
              <th style="padding: 6px; border: 1px solid #cbd5e1; text-align: center;">الحالة</th>
            </tr>
          </thead>
          <tbody>
            ${orders.map(o => {
              const isDelivered = o.status === 'تم التسليم للعميل ✅' || o.status === 'تم التسليم';
              const rem = isDelivered ? 0 : (Number(o.remaining) || 0);
              const paid = isDelivered ? (Number(o.totalCost) || 0) : (Number(o.deposit) || Number(o.paidAmount) || 0);
              return `
                <tr style="border-bottom: 1px solid #e2e8f0;">
                  <td style="padding: 5px; border: 1px solid #e2e8f0; text-align: center; font-family: monospace;">${o.ticketNumber || '-'}</td>
                  <td style="padding: 5px; border: 1px solid #e2e8f0; text-align: center; font-family: monospace; font-weight: bold;">${o.hangerNumber || '--'}</td>
                  <td style="padding: 5px; border: 1px solid #e2e8f0; font-weight: bold;">${o.clientName}</td>
                  <td style="padding: 5px; border: 1px solid #e2e8f0; font-family: monospace;" dir="ltr">${o.clientPhone || '-'}</td>
                  <td style="padding: 5px; border: 1px solid #e2e8f0;">${o.garmentType}</td>
                  <td style="padding: 5px; border: 1px solid #e2e8f0; text-align: center; font-family: monospace;">${o.dateReceived || '-'}</td>
                  <td style="padding: 5px; border: 1px solid #e2e8f0; text-align: center; font-family: monospace;">${o.dueDate || '-'}</td>
                  <td style="padding: 5px; border: 1px solid #e2e8f0; text-align: center; font-family: monospace; font-weight: bold;">${o.totalCost}</td>
                  <td style="padding: 5px; border: 1px solid #e2e8f0; text-align: center; font-family: monospace; color: #16a34a;">${paid}</td>
                  <td style="padding: 5px; border: 1px solid #e2e8f0; text-align: center; font-family: monospace; font-weight: bold; color: ${rem > 0 ? '#dc2626' : '#16a34a'};">${rem > 0 ? rem : 'خالص'}</td>
                  <td style="padding: 5px; border: 1px solid #e2e8f0; text-align: center; font-size: 10px;">${o.status}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
          <tfoot>
            <tr style="background: #f8fafc; font-weight: bold; border-top: 2px solid #94a3b8;">
              <td colspan="7" style="padding: 8px; border: 1px solid #cbd5e1; text-align: right;">إجمالي السجل المفلتر (${orders.length} طلب):</td>
              <td style="padding: 8px; border: 1px solid #cbd5e1; text-align: center; font-family: monospace; font-size: 12px;">${totalCostSum.toLocaleString()} ${curr}</td>
              <td style="padding: 8px; border: 1px solid #cbd5e1; text-align: center; font-family: monospace; font-size: 12px; color: #16a34a;">${totalPaidSum.toLocaleString()} ${curr}</td>
              <td style="padding: 8px; border: 1px solid #cbd5e1; text-align: center; font-family: monospace; font-size: 12px; color: #dc2626;">${totalRemSum.toLocaleString()} ${curr}</td>
              <td style="padding: 8px; border: 1px solid #cbd5e1;"></td>
            </tr>
          </tfoot>
        </table>

        <div style="display: flex; justify-content: space-between; font-size: 11px; color: #64748b; border-top: 1px solid #cbd5e1; padding-top: 8px;">
          <span>طُبع بواسطة نظام الأرزاق بالله لإدارة المكواة والمبيعات</span>
          <span>صفحة 1 من 1</span>
        </div>
      </div>
    `;

    this.executePrint(html, `سجل_المكوى_المفلتر_${dateStr}`, 'thermal');
  },
  printItemReport(itemId) {
    if (!window.ERP || !window.ERP.getItemReportData) return;
    const data = window.ERP.getItemReportData(itemId);
    if (!data) return;

    const s = window.DB.data.settings || {};
    const curr = s.currency || 'ج.م';
    const item = data.item;
    const printDate = window.ERP.formatStandardDate();

    const rowsHtml = data.timeline.map((r, i) => `
      <tr style="border-bottom: 1px solid #cbd5e1; ${i % 2 === 0 ? 'background:#f8fafc;' : ''}">
        <td style="padding:6px; text-align:center; font-family:monospace;" dir="ltr">${window.ERP.formatDateText(r.date, r.time)}</td>
        <td style="padding:6px; text-align:center; font-weight:bold; color:${r.type === 'sale' ? '#4338ca' : '#047857'};">${r.typeLabel}</td>
        <td style="padding:6px; text-align:center; font-family:monospace;">#${r.docId}</td>
        <td style="padding:6px;">${r.party}</td>
        <td style="padding:6px; text-align:center; font-weight:bold;">${r.type === 'sale' ? '-' : '+'}${r.qty}</td>
        <td style="padding:6px; text-align:center; font-family:monospace;">${Number(r.unitPrice).toFixed(1)} ${curr}</td>
        <td style="padding:6px; text-align:center; font-weight:bold;">${Number(r.total).toLocaleString()} ${curr}</td>
        <td style="padding:6px; text-align:center; font-weight:bold; color:#047857;">${r.profit > 0 ? '+' + Number(r.profit).toLocaleString() + ' ' + curr : '-'}</td>
      </tr>
    `).join('');

    const html = `
      <div style="font-family:'Cairo', sans-serif; direction:rtl; padding:20px; color:#1e293b;">
        <!-- الترويسة الرسمية -->
        <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #0f172a; padding-bottom:12px; margin-bottom:16px;">
          <div>
            <h1 style="margin:0; font-size:18pt; font-weight:900; color:#0f172a;">${s.storeName || 'الأرزاق بالله'}</h1>
            <p style="margin:2px 0; font-size:9pt; color:#64748b;">${s.storeSubtitle || 'مكواة وتفصيل ومبيعات ملابس جاهزة'}</p>
            <div style="font-size:8pt; color:#475569; margin-top:4px;">
              ${s.commercialRegister ? `<span>س.ت: ${s.commercialRegister}</span> | ` : ''}
              ${s.taxCard ? `<span>ب.ض: ${s.taxCard}</span> | ` : ''}
              ${s.vatNumber ? `<span>ض.ق.م: ${s.vatNumber}</span>` : ''}
            </div>
          </div>
          <div style="text-align:left; font-size:9pt;">
            <div style="background:#e0e7ff; color:#3730a3; padding:4px 10px; border-radius:8px; font-weight:900; display:inline-block; margin-bottom:4px;">
              كارت وحركة صنف رسمي
            </div>
            <div style="font-family:monospace; font-weight:bold;" dir="ltr">تاريخ الطباعة: ${printDate}</div>
          </div>
        </div>

        <!-- بطاقة بيانات الصنف -->
        <div style="background:#f1f5f9; border:1px solid #cbd5e1; border-radius:12px; padding:12px; margin-bottom:16px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
            <h2 style="margin:0; font-size:13pt; font-weight:900; color:#1e293b;">${item.name}</h2>
            <span style="font-family:monospace; font-size:10pt; font-weight:bold; background:#fff; padding:2px 8px; border-radius:6px; border:1px solid #cbd5e1;">كود: ${item.code || item.id}</span>
          </div>
          <div style="display:grid; grid-template-columns: repeat(4, 1fr); gap:10px; font-size:9pt;">
            <div><strong>الفئة:</strong> ${item.category || 'ملابس'}</div>
            <div><strong>سعر الشراء:</strong> ${data.cost} ${curr}</div>
            <div><strong>سعر البيع:</strong> ${data.sell} ${curr}</div>
            <div><strong>ربح القطعة:</strong> +${data.unitProfit} ${curr} (${data.profitMarginPercent}%)</div>
          </div>
        </div>

        <!-- ملخص إحصائيات الحركة -->
        <div style="display:grid; grid-template-columns: repeat(4, 1fr); gap:10px; margin-bottom:16px; text-align:center;">
          <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:8px;">
            <div style="font-size:8pt; color:#64748b; font-weight:bold;">رصيد المخزن الحالي</div>
            <div style="font-size:14pt; font-weight:900; font-family:monospace; color:#0f172a;">${data.stock} ${item.unit || 'قطعة'}</div>
            <div style="font-size:7.5pt; color:#64748b;">قيمة: ${data.stockCostValue.toLocaleString()} ${curr}</div>
          </div>
          <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:8px; padding:8px;">
            <div style="font-size:8pt; color:#166534; font-weight:bold;">إجمالي المشتريات (الوارد)</div>
            <div style="font-size:14pt; font-weight:900; font-family:monospace; color:#15803d;">${data.totalPurchasedQty} قطعة</div>
            <div style="font-size:7.5pt; color:#166534;">تكلفة: ${data.totalPurchasedCost.toLocaleString()} ${curr}</div>
          </div>
          <div style="background:#eef2ff; border:1px solid #c7d2fe; border-radius:8px; padding:8px;">
            <div style="font-size:8pt; color:#3730a3; font-weight:bold;">إجمالي المبيعات (المنصرف)</div>
            <div style="font-size:14pt; font-weight:900; font-family:monospace; color:#4338ca;">${data.totalSoldQty} قطعة</div>
            <div style="font-size:7.5pt; color:#3730a3;">إيراد: ${data.totalSoldRevenue.toLocaleString()} ${curr}</div>
          </div>
          <div style="background:#ecfdf5; border:1px solid #a7f3d0; border-radius:8px; padding:8px;">
            <div style="font-size:8pt; color:#065f46; font-weight:bold;">صافي الأرباح المحققة</div>
            <div style="font-size:14pt; font-weight:900; font-family:monospace; color:#059669;">+${data.totalProfit.toLocaleString()} ${curr}</div>
            <div style="font-size:7.5pt; color:#065f46;">${data.turnoverLabel}</div>
          </div>
        </div>

        <!-- جدول الحركات التفصيلي -->
        <h3 style="font-size:10.5pt; font-weight:900; margin:0 0 8px 0; color:#334155;">سجل حركات الوارد والمنصرف:</h3>
        <table style="width:100%; border-collapse:collapse; font-size:8.5pt;">
          <thead>
            <tr style="background:#1e293b; color:#fff;">
              <th style="padding:6px; text-align:center;">التاريخ والوقت</th>
              <th style="padding:6px; text-align:center;">نوع الحركة</th>
              <th style="padding:6px; text-align:center;">رقم المستند</th>
              <th style="padding:6px; text-align:right;">الطرف (العميل / المورد)</th>
              <th style="padding:6px; text-align:center;">الكمية</th>
              <th style="padding:6px; text-align:center;">السعر</th>
              <th style="padding:6px; text-align:center;">الإجمالي</th>
              <th style="padding:6px; text-align:center;">الربح</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml || '<tr><td colspan="8" style="text-align:center; padding:15px; color:#94a3b8;">لا توجد حركات مسجلة للصنف</td></tr>'}
          </tbody>
        </table>

        <!-- التوقيع والاعتماد -->
        <div style="display:flex; justify-content:space-between; margin-top:24px; padding-top:16px; border-top:1px dashed #cbd5e1; font-size:8.5pt;">
          <div>المسؤول: __________________</div>
          <div>المحاسب: __________________</div>
          <div>ختم المحل: __________________</div>
        </div>
      </div>
    `;

    this.executePrint(html);
  },

  // تصدير حركة الصنف إلى Excel
  exportItemReportExcel(itemId) {
    if (!window.ERP || !window.ERP.getItemReportData) return;
    const data = window.ERP.getItemReportData(itemId);
    if (!data) return;

    if (typeof XLSX === 'undefined') {
      alert('مكتبة SheetJS غير متوفرة للتصدير');
      return;
    }

    const item = data.item;
    const rows = [
      ['تقرير وحركة الصنف الشامل (كارت الصنف)'],
      ['اسم الصنف:', item.name, 'كود الصنف:', item.code || item.id],
      ['التصنيف:', item.category || 'ملابس', 'الوحدة:', item.unit || 'قطعة'],
      ['سعر التكلفة:', data.cost, 'سعر البيع:', data.sell, 'ربح القطعة:', data.unitProfit],
      ['رصيد المخزون الحالي:', data.stock, 'إجمالي المشتريات:', data.totalPurchasedQty, 'إجمالي المبيعات:', data.totalSoldQty, 'صافي الربح:', data.totalProfit],
      [],
      ['تاريخ الحركة', 'نوع الحركة', 'رقم المستند', 'الطرف (العميل/المورد)', 'الكمية', 'سعر الوحدة', 'إجمالي القيمة', 'الربح المحقق']
    ];

    data.timeline.forEach(r => {
      rows.push([
        window.ERP.formatDateText(r.date, r.time),
        r.typeLabel,
        r.docId,
        r.party,
        r.qty,
        r.unitPrice,
        r.total,
        r.profit || 0
      ]);
    });

    const ws = XLSX.utils.aoa_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'كارت_الصنف');
    XLSX.writeFile(wb, `تقرير_صنف_${item.name.replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  },

  // طباعة سجل الحركات الشامل والرقابة المحاسبية
  printActivityLog() {
    if (!window.ERP || !window.ERP.getAllSystemActivities) return;
    const all = window.ERP.getAllSystemActivities();
    const q = (document.getElementById('act-search-input')?.value || '').trim().toLowerCase();
    const mod = document.getElementById('act-filter-module')?.value || 'all';
    const type = document.getElementById('act-filter-type')?.value || 'all';
    const dateRange = document.getElementById('act-filter-date')?.value || 'all';

    const todayStr = new Date().toISOString().split('T')[0];
    const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];

    const filtered = all.filter(item => {
      if (q) {
        const text = `${item.id || ''} ${item.title || ''} ${item.details || ''} ${item.actor || ''} ${item.pocket || ''}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      if (mod !== 'all' && item.module !== mod) return false;
      if (type !== 'all' && item.actionType !== type) return false;
      if (dateRange === 'today') {
        if (item.date !== todayStr) return false;
      } else if (dateRange === 'yesterday') {
        if (item.date !== yesterday) return false;
      } else if (dateRange === 'this_week') {
        const itemDate = new Date(item.date);
        const diffDays = (Date.now() - itemDate.getTime()) / (1000 * 3600 * 24);
        if (diffDays > 7 || diffDays < 0) return false;
      } else if (dateRange === 'this_month') {
        const ym = todayStr.substring(0, 7);
        if (!item.date || !item.date.startsWith(ym)) return false;
      }
      return true;
    });

    let sumIn = 0;
    let sumOut = 0;
    filtered.forEach(it => {
      sumIn += Number(it.amountIn) || 0;
      sumOut += Number(it.amountOut) || 0;
    });

    const s = (window.DB && window.DB.data && window.DB.data.settings) || {};
    const companyName = s.shopName || 'محل الأرزاق بالله';
    const printDate = new Date().toLocaleString('ar-EG');

    let rowsHtml = '';
    filtered.forEach(log => {
      rowsHtml += `
        <tr style="border-bottom: 1px solid #e2e8f0; font-size: 11px;">
          <td style="padding: 6px; text-align: center; font-family: monospace;">${log.id}<br><span style="font-size: 9px; color: #64748b;">${log.date} ${log.time || ''}</span></td>
          <td style="padding: 6px; font-weight: bold;">${log.actor || 'مستخدم'}</td>
          <td style="padding: 6px;">${log.module || '-'}</td>
          <td style="padding: 6px; text-align: center;">${log.actionType || '-'}</td>
          <td style="padding: 6px;">
            <div style="font-weight: bold;">${log.title || '-'}</div>
            <div style="font-size: 10px; color: #64748b;">${log.details || ''}</div>
          </td>
          <td style="padding: 6px; text-align: center; font-weight: bold; color: #047857;">${Number(log.amountIn) > 0 ? '+' + Number(log.amountIn).toLocaleString() : '-'}</td>
          <td style="padding: 6px; text-align: center; font-weight: bold; color: #b91c1c;">${Number(log.amountOut) > 0 ? '-' + Number(log.amountOut).toLocaleString() : '-'}</td>
          <td style="padding: 6px; text-align: center;">${log.pocket || 'الدرج'}</td>
        </tr>
      `;
    });

    const html = `
      <div style="padding: 20px; font-family: 'Cairo', sans-serif; direction: rtl; text-align: right; color: #0f172a;">
        <div style="text-align: center; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 15px;">
          <h2 style="margin: 0; font-size: 18px; font-weight: 900;">${companyName}</h2>
          <h3 style="margin: 4px 0; font-size: 14px; font-weight: bold; color: #4338ca;">سجل الحركات الشامل والرقابة المحاسبية (Audit Trail)</h3>
          <div style="font-size: 11px; color: #64748b; margin-top: 4px;">تاريخ واستخراج التقرير: ${printDate} | عدد الحركات: ${filtered.length}</div>
        </div>

        <div style="display: flex; justify-content: space-between; margin-bottom: 12px; font-size: 12px; background: #f8fafc; padding: 10px; border-radius: 8px; border: 1px solid #e2e8f0;">
          <div><strong>القسم:</strong> ${mod === 'all' ? 'الكل' : mod} | <strong>نوع الإجراء:</strong> ${type === 'all' ? 'الكل' : type}</div>
          <div><strong>إجمالي الوارد (+):</strong> <span style="color:#047857; font-weight:bold;">${sumIn.toLocaleString()} ج.م</span> | <strong>إجمالي المنصرف (-):</strong> <span style="color:#b91c1c; font-weight:bold;">${sumOut.toLocaleString()} ج.م</span></div>
        </div>

        <table style="width: 100%; border-collapse: collapse; margin-top: 10px;">
          <thead>
            <tr style="background: #f1f5f9; border-bottom: 2px solid #cbd5e1; font-size: 11px; font-weight: 900;">
              <th style="padding: 8px; text-align: center;">الكود والتاريخ</th>
              <th style="padding: 8px; text-align: right;">المنفذ</th>
              <th style="padding: 8px; text-align: right;">القسم</th>
              <th style="padding: 8px; text-align: center;">نوع الإجراء</th>
              <th style="padding: 8px; text-align: right;">البيان والتفاصيل</th>
              <th style="padding: 8px; text-align: center;">وارد (+)</th>
              <th style="padding: 8px; text-align: center;">منصرف (-)</th>
              <th style="padding: 8px; text-align: center;">الخزينة</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
          <tfoot>
            <tr style="background: #f8fafc; font-weight: bold; border-top: 2px solid #0f172a;">
              <td colspan="5" style="padding: 8px;">الإجماليات (${filtered.length} حركة)</td>
              <td style="padding: 8px; text-align: center; color: #047857;">+${sumIn.toLocaleString()} ج.م</td>
              <td style="padding: 8px; text-align: center; color: #b91c1c;">-${sumOut.toLocaleString()} ج.م</td>
              <td style="padding: 8px; text-align: center; font-size: 10px;">الصافي: ${(sumIn - sumOut).toLocaleString()} ج.م</td>
            </tr>
          </tfoot>
        </table>
      </div>
    `;

    this.executePrint(html, `سجل_الحركات_${todayStr}`, 'invoice');
  },

  // تصدير سجل الحركات إلى ملف Excel
  exportActivityLogExcel() {
    if (!window.ERP || !window.ERP.getAllSystemActivities) return;
    if (typeof XLSX === 'undefined') {
      if (window.ERP && window.ERP.showUndoToast) window.ERP.showUndoToast('⚠️ مكتبة الإكسيل غير متوفرة حالياً');
      return;
    }

    const all = window.ERP.getAllSystemActivities();
    const q = (document.getElementById('act-search-input')?.value || '').trim().toLowerCase();
    const mod = document.getElementById('act-filter-module')?.value || 'all';
    const type = document.getElementById('act-filter-type')?.value || 'all';
    const dateRange = document.getElementById('act-filter-date')?.value || 'all';

    const todayStr = new Date().toISOString().split('T')[0];
    const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];

    const filtered = all.filter(item => {
      if (q) {
        const text = `${item.id || ''} ${item.title || ''} ${item.details || ''} ${item.actor || ''} ${item.pocket || ''}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      if (mod !== 'all' && item.module !== mod) return false;
      if (type !== 'all' && item.actionType !== type) return false;
      if (dateRange === 'today') {
        if (item.date !== todayStr) return false;
      } else if (dateRange === 'yesterday') {
        if (item.date !== yesterday) return false;
      } else if (dateRange === 'this_week') {
        const itemDate = new Date(item.date);
        const diffDays = (Date.now() - itemDate.getTime()) / (1000 * 3600 * 24);
        if (diffDays > 7 || diffDays < 0) return false;
      } else if (dateRange === 'this_month') {
        const ym = todayStr.substring(0, 7);
        if (!item.date || !item.date.startsWith(ym)) return false;
      }
      return true;
    });

    const exportData = filtered.map(log => ({
      'كود الحركة': log.id,
      'التاريخ': log.date,
      'الوقت': log.time || '',
      'المنفذ': log.actor || '',
      'القسم / الموديول': log.module || '',
      'نوع الإجراء': log.actionType || '',
      'عنوان الحركة': log.title || '',
      'التفاصيل والبيان': log.details || '',
      'قبل الحركة': log.beforeValue || '',
      'بعد الحركة': log.afterValue || '',
      'وارد (+)': Number(log.amountIn) || 0,
      'منصرف (-)': Number(log.amountOut) || 0,
      'الخزينة': log.pocket || '',
      'رصيد الكاش بعدها': Number(log.cashAfter) || 0
    }));

    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'سجل_الحركات');
    XLSX.writeFile(wb, `سجل_الحركات_المحاسبية_${todayStr}.xlsx`);
    if (window.ERP && window.ERP.showUndoToast) window.ERP.showUndoToast('✅ تم تصدير سجل الحركات إلى ملف Excel بنجاح');
  },

};
