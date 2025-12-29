# Testing Signup Flow - Step by Step

## ✅ Expected Flow After Fixes

### Step 1: User Submits Signup Form
- **URL:** http://localhost:3000/register
- **Action:** Fill form and click "Create Account"
- **Expected:** Form submits without errors

### Step 2: Backend Processes Request
- **Endpoint:** POST http://localhost:5000/api/auth/register
- **Request Headers:**
  ```
  Origin: http://localhost:3000
  Content-Type: application/json
  ```
- **Request Body:**
  ```json
  {
    "email": "test@example.com",
    "password": "test1234",
    "name": "Test User"
  }
  ```
- **Expected Response:**
  - Status: `201 Created`
  - Headers include: `Access-Control-Allow-Origin: http://localhost:3000`
  - Body:
    ```json
    {
      "user": {
        "id": "...",
        "email": "test@example.com",
        "name": "Test User"
      },
      "accessToken": "eyJ...",
      "refreshToken": "eyJ...",
      "expiresAt": "2024-..."
    }
    ```

### Step 3: Frontend Receives Response
- **Expected:**
  - ✅ No CORS error in console
  - ✅ Response parsed successfully
  - ✅ Tokens stored in localStorage
  - ✅ User data stored in localStorage
  - ✅ User state updated in context

### Step 4: Redirect to Dashboard
- **Action:** `router.push('/dashboard')` executes
- **Expected:**
  - ✅ URL changes to http://localhost:3000/dashboard
  - ✅ No 404 error
  - ✅ Dashboard page loads

### Step 5: Dashboard Authenticates
- **Action:** Dashboard checks authentication
- **Expected:**
  - ✅ Reads token from localStorage
  - ✅ Makes API calls with Authorization header
  - ✅ Dashboard renders successfully
  - ✅ Stats load (may show zeros)

## 🧪 Manual Test Steps

1. **Open Browser DevTools**
   - Press F12
   - Go to Network tab
   - Go to Console tab

2. **Navigate to Register Page**
   - Go to http://localhost:3000/register
   - Verify page loads

3. **Fill Signup Form**
   - Name: Test User
   - Email: test@example.com
   - Password: test1234

4. **Submit Form**
   - Click "Create Account"
   - Watch Network tab for request

5. **Check Network Request**
   - Find `POST /api/auth/register`
   - Check Status: Should be `201`
   - Check Response Headers: Should include `Access-Control-Allow-Origin`
   - Check Response Body: Should have user + tokens

6. **Check Console**
   - Should see NO CORS errors
   - Should see success toast

7. **Check Redirect**
   - URL should change to `/dashboard`
   - Dashboard should load

8. **Check localStorage**
   - DevTools → Application → Local Storage
   - Should see:
     - `accessToken`
     - `refreshToken`
     - `user` (JSON string)

9. **Verify Dashboard**
   - Should see dashboard content
   - No errors in console
   - Stats may show zeros (normal for new user)

## 🔍 Debugging Checklist

If signup still fails:

### Check Backend
- [ ] Backend server is running on port 5000
- [ ] Database is connected
- [ ] CORS middleware is configured
- [ ] Check backend console for errors

### Check Frontend
- [ ] Frontend is running on port 3000
- [ ] `.env.local` has correct API URL
- [ ] Check browser console for errors
- [ ] Check Network tab for failed requests

### Check CORS
- [ ] Request includes `Origin: http://localhost:3000`
- [ ] Response includes `Access-Control-Allow-Origin`
- [ ] No CORS errors in console

### Check Authentication
- [ ] Tokens are in localStorage
- [ ] User data is in localStorage
- [ ] Dashboard can read tokens

## 📝 Common Issues & Solutions

### Issue: "CORS policy: No 'Access-Control-Allow-Origin' header"
**Solution:** 
- Restart backend server
- Verify CORS middleware is before helmet
- Check `FRONTEND_URL` in backend `.env`

### Issue: "404 Not Found" after signup
**Solution:**
- Verify redirect goes to `/dashboard` (not `/onboarding`)
- Check if dashboard page exists

### Issue: Dashboard shows "Loading..." forever
**Solution:**
- Check if token is in localStorage
- Check if API calls are being made
- Check browser console for errors

### Issue: "User not authenticated" after signup
**Solution:**
- Verify user data is stored in localStorage
- Check if `refreshAuth()` is working
- Verify token is valid

## ✅ Success Criteria

Signup flow is working if:
- ✅ No CORS errors
- ✅ Signup returns 201 status
- ✅ Redirects to `/dashboard`
- ✅ Dashboard loads (200 status)
- ✅ User is authenticated
- ✅ Can see dashboard content




